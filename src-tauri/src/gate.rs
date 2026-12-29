//! Bekleme kapısı: "Başlat ve katıl"da oyun sunucuyla aynı anda açılır. Oyun önce hazır olursa
//! Minecraft "bağlantı reddedildi" demesin diye buraya (`127.0.0.1:<dünyanın kapısı>`) bağlanır; kapı
//! girişi dünya açılana kadar tutar, sonra sunucuya olduğu gibi geçirir. Yalnız bu bilgisayardan
//! erişilir; arkadaşların yolu ve sunucunun kendi portu değişmez.

use std::collections::HashMap;
use std::net::Ipv4Addr;
use std::ops::RangeInclusive;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Listener, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::time::Instant;
use tokio_util::sync::CancellationToken;

use crate::commands::{AppState, server_port};
use crate::error::{AppError, AppResult};
use crate::instance::{self, Instance};
use crate::p2p::mc_login;
use crate::paths;
use crate::server::{EVENT_STATUS, ServerStatus};
use crate::start_times;

const FILE: &str = "gates.json";
/// Katılınan dünyaların portlarından (25600-25999) ayrı aralık.
const PORTS: RangeInclusive<u16> = 26000..=26399;
/// Login Plugin Request bu protokolden (1.13) beri var; eskisinde oyun 30 sn sonra kendisi bırakır.
const ASK_SINCE: i32 = 393;

/// Beklemenin süreleri (testlerde kısalır).
#[derive(Clone, Copy)]
struct Waits {
    /// İlk iki paketin gelmesi.
    login: Duration,
    /// Dünyanın durumuna bakma aralığı.
    poll: Duration,
    /// Oyun 30 sn ses duymazsa bağlantıyı bırakır; ondan sık bir ara paket.
    ask: Duration,
    /// Açılırken kapanan dünya bu kadar sürede yeniden açılmazsa vazgeçilir.
    reopen: Duration,
    /// Dünya açıldığında yanıtı beklenen ara paket için.
    answer: Duration,
    /// Yeni açılan sunucunun yanıtsız kapattığı girişler arasında.
    retry: Duration,
    max: Duration,
}

const WAITS: Waits = Waits {
    login: Duration::from_secs(10),
    poll: Duration::from_millis(200),
    ask: Duration::from_secs(10),
    reopen: Duration::from_secs(5),
    answer: Duration::from_secs(5),
    retry: Duration::from_millis(500),
    max: Duration::from_secs(3 * 60),
};

/// Yanıtsız kapanan giriş en çok bu kadar denenir.
const TRIES: usize = 10;

/// Kapının arkasındaki dünya.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum World {
    Closed,
    Opening,
    /// Sunucunun portu.
    Open(u16),
}

#[derive(Default)]
struct Inner {
    /// Dünya → kapısının portu (`gates.json`): profildeki adres hep aynı kalsın.
    ports: HashMap<String, u16>,
    listening: HashMap<String, CancellationToken>,
}

pub struct Gates {
    file: PathBuf,
    inner: Mutex<Inner>,
}

impl Gates {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn save(&self, inner: &Inner) {
        let saved = serde_json::to_vec_pretty(&inner.ports)
            .map_err(AppError::from)
            .and_then(|b| crate::client::write_atomic(&self.file, &b));
        if let Err(e) = saved {
            background!("kapı kaydedilemedi: {e}");
        }
    }
}

/// Kayıtlı port boşsa o, değilse başka dünyanın kullanmadığı ilk boş port.
fn bind(saved: Option<u16>, taken: &[u16]) -> Option<(std::net::TcpListener, u16)> {
    let open = |p: u16| {
        std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, p))
            .ok()
            .map(|l| (l, p))
    };
    saved
        .and_then(open)
        .or_else(|| PORTS.filter(|p| !taken.contains(p)).find_map(open))
}

/// Dünyanın kapısını açar (açıksa dokunmaz) ve portunu verir.
fn open(app: &AppHandle, id: &str) -> AppResult<u16> {
    let gates = app.state::<Gates>();
    let mut inner = gates.lock();
    let saved = inner.ports.get(id).copied();
    if let Some(port) = saved.filter(|_| inner.listening.contains_key(id)) {
        return Ok(port);
    }
    let taken: Vec<u16> = inner.ports.values().copied().collect();
    let (listener, port) = bind(saved, &taken).ok_or_else(|| AppError::msg("boş port yok"))?;
    listener.set_nonblocking(true)?;
    let token = CancellationToken::new();
    inner.listening.insert(id.to_string(), token.clone());
    if saved != Some(port) {
        inner.ports.insert(id.to_string(), port);
        gates.save(&inner);
    }
    drop(inner);

    let (app, id) = (app.clone(), id.to_string());
    tauri::async_runtime::spawn(async move {
        let listener = match tokio::net::TcpListener::from_std(listener) {
            Ok(l) => l,
            Err(e) => {
                background!("kapı dinlenemedi: {e}");
                app.state::<Gates>().lock().listening.remove(&id);
                return;
            }
        };
        loop {
            let accepted = tokio::select! {
                _ = token.cancelled() => return,
                a = listener.accept() => a,
            };
            let Ok((tcp, _)) = accepted else {
                tokio::time::sleep(WAITS.poll).await;
                continue;
            };
            let (app, id) = (app.clone(), id.clone());
            tauri::async_runtime::spawn(async move {
                let arrived = || start_times::mark(&app, &id, "oyun kapıda");
                if let Err(e) = pass(tcp, || world(&app, &id), arrived, WAITS).await {
                    crate::companion::log(&app, &format!("kapı: bağlantı koptu: {e}"));
                }
            });
        }
    });
    Ok(port)
}

fn world(app: &AppHandle, id: &str) -> World {
    match app.state::<AppState>().servers.status(id) {
        ServerStatus::Starting => World::Opening,
        ServerStatus::Running => {
            let fallback = instance::get(app, id).map_or(25565, |i| i.port);
            World::Open(paths::server_dir(app, id).map_or(fallback, |d| server_port(&d, fallback)))
        }
        _ => World::Closed,
    }
}

/// Oyunun bağlanacağı adres. Kapı açılamazsa sunucunun kendi adresi (oyun o zaman beklemeyi bilmez).
pub fn address(app: &AppHandle, inst: &Instance) -> String {
    match open(app, &inst.id) {
        Ok(port) => format!("127.0.0.1:{port}"),
        Err(e) => {
            background!("kapı açılamadı: {e}");
            let port =
                paths::server_dir(app, &inst.id).map_or(inst.port, |d| server_port(&d, inst.port));
            format!("localhost:{port}")
        }
    }
}

/// Dünya silindi: kapısı kapanır, portu başka dünyaya kalır.
pub fn forget(app: &AppHandle, id: &str) {
    let gates = app.state::<Gates>();
    let mut inner = gates.lock();
    if let Some(token) = inner.listening.remove(id) {
        token.cancel();
    }
    if inner.ports.remove(id).is_some() {
        gates.save(&inner);
    }
}

#[derive(serde::Deserialize)]
struct StatusPayload {
    id: String,
    status: String,
}

/// Profili kapıya bakan dünya "Başlat" ile de açılsa kapısı hazır olur (oyunu oyuncu kendisi açabilir).
pub fn install(app: &AppHandle, data: &std::path::Path) {
    let file = data.join(FILE);
    let ports = std::fs::read(&file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    app.manage(Gates {
        file,
        inner: Mutex::new(Inner {
            ports,
            ..Default::default()
        }),
    });
    let handle = app.clone();
    app.listen_any(EVENT_STATUS, move |event| {
        let Ok(p) = serde_json::from_str::<StatusPayload>(event.payload()) else {
            return;
        };
        let known = || handle.state::<Gates>().lock().ports.contains_key(&p.id);
        if p.status == "starting"
            && known()
            && let Err(e) = open(&handle, &p.id)
        {
            background!("kapı açılamadı: {e}");
        }
    });
}

enum Waited {
    /// Dünya açık: sunucuya iletilecek ek baytlarla.
    Open(u16, Vec<u8>),
    /// Oyuncu vazgeçti.
    Gone,
    Refused(String),
}

/// Tek bağlantı: girişi okur, dünya açılana kadar tutar, sonra sunucuya bağlar.
async fn pass(
    mut tcp: TcpStream,
    world: impl Fn() -> World,
    arrived: impl Fn(),
    w: Waits,
) -> std::io::Result<()> {
    let _ = tcp.set_nodelay(true);
    let Ok(login) = tokio::time::timeout(w.login, mc_login::read_login(&mut tcp)).await else {
        return Ok(());
    };
    let mut first = login?.consumed;
    let port = match (mc_login::is_login(&first), world()) {
        // Sunucu listesi pingi beklemez: kapalı dünya listede kapalı görünür.
        (false, World::Open(port)) => port,
        (false, _) => return Ok(()),
        (true, _) => {
            arrived();
            match wait(&mut tcp, mc_login::protocol(&first), &world, w).await? {
                Waited::Open(port, more) => {
                    first.extend(more);
                    port
                }
                Waited::Gone => return Ok(()),
                Waited::Refused(message) => return refuse(tcp, &message).await,
            }
        }
    };
    if !mc_login::is_login(&first) {
        let mut server = connect(port, &first).await?;
        let _ = tokio::io::copy_bidirectional(&mut tcp, &mut server).await;
        return Ok(());
    }
    // Minecraft "hazır" dediği ilk anda gelen girişi bazen tek bayt yanıtlamadan kapatıyor (ölçüldü:
    // 8 denemenin 4'ü). Oyun yanıt gelene kadar bir şey göndermediği için aynı giriş yeniden denenir.
    for n in 0..TRIES {
        if n > 0 {
            tokio::time::sleep(w.retry).await;
        }
        let Ok(mut server) = connect(port, &first).await else {
            continue;
        };
        let mut answer = vec![0u8; 4096];
        let mut early = [0u8; 1];
        let read = tokio::select! {
            read = server.read(&mut answer) => read.unwrap_or(0),
            // Oyuncu vazgeçti.
            gone = tcp.peek(&mut early) => match gone {
                Ok(0) | Err(_) => return Ok(()),
                Ok(_) => server.read(&mut answer).await.unwrap_or(0),
            },
        };
        if read == 0 {
            continue;
        }
        tcp.write_all(&answer[..read]).await?;
        // Oyun ya da sunucu bağlantıyı kesince biten akış hata sayılmaz.
        let _ = tokio::io::copy_bidirectional(&mut tcp, &mut server).await;
        return Ok(());
    }
    refuse(tcp, &try_again()).await
}

async fn connect(port: u16, first: &[u8]) -> std::io::Result<TcpStream> {
    let mut server = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await?;
    let _ = server.set_nodelay(true);
    server.write_all(first).await?;
    Ok(server)
}

async fn wait(
    tcp: &mut TcpStream,
    protocol: Option<i32>,
    world: &impl Fn() -> World,
    w: Waits,
) -> std::io::Result<Waited> {
    let start = Instant::now();
    let can_ask = protocol.is_some_and(|p| p >= ASK_SINCE);
    let (mut asked, mut answered) = (0i32, 0usize);
    let (mut incoming, mut more) = (Vec::new(), Vec::new());
    let mut next_ask = start + w.ask;
    let (mut opening, mut closed_at, mut open_at) = (false, None, None);
    loop {
        match world() {
            World::Open(port) => {
                // Yoldaki yanıt sunucuya gitmesin: sunucu sormadığı bir yanıtı alınca oyuncuyu atar.
                if answered >= asked as usize && incoming.is_empty() {
                    return Ok(Waited::Open(port, more));
                }
                if open_at.get_or_insert_with(Instant::now).elapsed() > w.answer {
                    return Ok(Waited::Refused(try_again()));
                }
            }
            World::Opening => {
                (opening, closed_at) = (true, None);
                if Instant::now() >= next_ask && can_ask {
                    asked += 1;
                    next_ask += w.ask;
                    tcp.write_all(&mc_login::login_query(asked)).await?;
                }
            }
            World::Closed if !opening => {
                return Ok(Waited::Refused(tx!(
                    "Dünya kapalı. Cubby'den açıp yeniden dene.",
                    "The world is closed. Open it in Cubby and try again."
                )));
            }
            World::Closed => {
                if closed_at.get_or_insert_with(Instant::now).elapsed() > w.reopen {
                    return Ok(Waited::Refused(tx!(
                        "Dünya açılamadı, Cubby'ye bak.",
                        "The world couldn't open. Take a look at Cubby."
                    )));
                }
            }
        }
        if start.elapsed() > w.max {
            return Ok(Waited::Refused(try_again()));
        }
        tokio::select! {
            read = tcp.read_buf(&mut incoming) => match read {
                Ok(0) | Err(_) => return Ok(Waited::Gone),
                Ok(_) => answered += mc_login::take_query_answers(&mut incoming, &mut more),
            },
            _ = tokio::time::sleep(w.poll) => {}
        }
    }
}

fn try_again() -> String {
    tx!(
        "Dünya hâlâ açılıyor, birazdan yeniden dene.",
        "The world is still opening. Try again in a moment."
    )
}

async fn refuse(mut tcp: TcpStream, message: &str) -> std::io::Result<()> {
    tcp.write_all(&mc_login::disconnect_packet(message)).await?;
    tcp.shutdown().await?;
    // Oyun mesajı okuyup kendisi kapatsın.
    let _ = tokio::time::timeout(Duration::from_secs(2), async {
        let mut rest = [0u8; 256];
        while matches!(tcp.read(&mut rest).await, Ok(n) if n > 0) {}
    })
    .await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::p2p::mc_login::test_packets::{handshake, login_start};
    use std::sync::Arc;

    const FAST: Waits = Waits {
        login: Duration::from_secs(2),
        poll: Duration::from_millis(5),
        ask: Duration::from_millis(40),
        reopen: Duration::from_millis(60),
        answer: Duration::from_millis(300),
        retry: Duration::from_millis(20),
        max: Duration::from_secs(2),
    };

    async fn local() -> (tokio::net::TcpListener, u16) {
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let p = l.local_addr().unwrap().port();
        (l, p)
    }

    /// Kapıyı verilen dünya durumuyla açar; oyunun ucunu döner.
    async fn game(state: Arc<Mutex<World>>, w: Waits) -> TcpStream {
        let (l, port) = local().await;
        tokio::spawn(async move {
            let (tcp, _) = l.accept().await.unwrap();
            if let Err(e) = pass(tcp, || *state.lock().unwrap(), || {}, w).await {
                println!("kapı: {e}");
            }
        });
        TcpStream::connect(("127.0.0.1", port)).await.unwrap()
    }

    /// Uzunluk önekli bir paketin gövdesi.
    async fn frame(tcp: &mut TcpStream) -> Vec<u8> {
        let len = tcp.read_u8().await.unwrap() as usize;
        assert!(len < 128);
        let mut body = vec![0; len];
        tcp.read_exact(&mut body).await.unwrap();
        body
    }

    fn login(protocol: i32) -> Vec<u8> {
        [handshake(protocol, 2), login_start("Steve")].concat()
    }

    #[tokio::test]
    async fn early_game_waits_and_every_byte_arrives() {
        let (server, port) = local().await;
        let state = Arc::new(Mutex::new(World::Opening));
        let mut tcp = game(state.clone(), FAST).await;
        tcp.write_all(&login(772)).await.unwrap();
        // Ara paket gelir; oyun "anlamadım" der (0x02, numara, yok).
        let ask = frame(&mut tcp).await;
        assert_eq!(ask[..2], [0x04, 1]);
        tcp.write_all(&[3, 0x02, 1, 0]).await.unwrap();
        *state.lock().unwrap() = World::Open(port);
        let (mut s, _) = server.accept().await.unwrap();
        let mut got = vec![0; login(772).len()];
        s.read_exact(&mut got).await.unwrap();
        assert_eq!(got, login(772), "yanıt sunucuya sızmamalı");
        // Sonrası iki yönde olduğu gibi akar.
        s.write_all(b"merhaba").await.unwrap();
        let mut back = [0; 7];
        tcp.read_exact(&mut back).await.unwrap();
        assert_eq!(&back, b"merhaba");
        tcp.write_all(b"selam").await.unwrap();
        let mut there = [0; 5];
        s.read_exact(&mut there).await.unwrap();
        assert_eq!(&there, b"selam");
    }

    #[tokio::test]
    async fn answer_on_the_way_is_swallowed() {
        let (server, port) = local().await;
        let state = Arc::new(Mutex::new(World::Opening));
        let mut tcp = game(state.clone(), FAST).await;
        tcp.write_all(&login(772)).await.unwrap();
        frame(&mut tcp).await;
        // Dünya yanıt gelmeden açılır; yanıt iki parça hâlinde gelir.
        *state.lock().unwrap() = World::Open(port);
        tokio::time::sleep(Duration::from_millis(30)).await;
        tcp.write_all(&[3, 0x02]).await.unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;
        tcp.write_all(&[1, 0]).await.unwrap();
        let (mut s, _) = server.accept().await.unwrap();
        tcp.shutdown().await.unwrap();
        let mut got = Vec::new();
        s.read_to_end(&mut got).await.unwrap();
        assert_eq!(got, login(772));
    }

    #[tokio::test]
    async fn silently_closed_login_is_tried_again() {
        let (server, port) = local().await;
        let state = Arc::new(Mutex::new(World::Open(port)));
        let mut tcp = game(state, FAST).await;
        tcp.write_all(&login(772)).await.unwrap();
        for _ in 0..2 {
            let (mut s, _) = server.accept().await.unwrap();
            let mut got = vec![0; login(772).len()];
            s.read_exact(&mut got).await.unwrap();
        }
        let (mut s, _) = server.accept().await.unwrap();
        let mut got = vec![0; login(772).len()];
        s.read_exact(&mut got).await.unwrap();
        assert_eq!(got, login(772), "her denemede aynı giriş");
        s.write_all(b"tamam").await.unwrap();
        let mut back = [0; 5];
        tcp.read_exact(&mut back).await.unwrap();
        assert_eq!(&back, b"tamam");
        // Yanıt geldikten sonra kapanan bağlantı yeniden denenmez.
        drop(s);
        let mut rest = Vec::new();
        tcp.read_to_end(&mut rest).await.unwrap();
        assert!(rest.is_empty());
    }

    #[tokio::test]
    async fn open_world_passes_at_once() {
        let (server, port) = local().await;
        let state = Arc::new(Mutex::new(World::Open(port)));
        let mut tcp = game(state, WAITS).await;
        let began = Instant::now();
        tcp.write_all(&login(772)).await.unwrap();
        let (mut s, _) = server.accept().await.unwrap();
        let mut got = vec![0; login(772).len()];
        s.read_exact(&mut got).await.unwrap();
        assert!(began.elapsed() < Duration::from_millis(150));
    }

    #[tokio::test]
    async fn failed_and_closed_worlds_say_why() {
        // Açılırken çöken dünya: kısa süre yeniden açılması beklenir, sonra söylenir.
        let state = Arc::new(Mutex::new(World::Opening));
        let mut tcp = game(state.clone(), FAST).await;
        tcp.write_all(&login(47)).await.unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;
        *state.lock().unwrap() = World::Closed;
        let mut got = Vec::new();
        tcp.read_to_end(&mut got).await.unwrap();
        assert_eq!(got[1], 0, "eski sürüme ara paket gitmez, yalnız mesaj");
        assert!(String::from_utf8_lossy(&got).contains("Cubby"));

        let closed = Arc::new(Mutex::new(World::Closed));
        let mut tcp = game(closed, FAST).await;
        tcp.write_all(&login(772)).await.unwrap();
        let mut got = Vec::new();
        tcp.read_to_end(&mut got).await.unwrap();
        assert!(String::from_utf8_lossy(&got).contains("Cubby"));
    }

    #[tokio::test]
    async fn ping_does_not_wait() {
        let state = Arc::new(Mutex::new(World::Opening));
        let mut tcp = game(state, WAITS).await;
        tcp.write_all(&handshake(772, 1)).await.unwrap();
        let mut got = Vec::new();
        let read = tokio::time::timeout(Duration::from_secs(1), tcp.read_to_end(&mut got)).await;
        assert!(read.is_ok() && got.is_empty());
    }

    /// Gerçek sunucuyla: açılırken gelen giriş bekler, dünya açılınca içeri alınır.
    /// `CUBBY_GATE_DIR` (Fabric sunucusu, `online-mode=false`), `CUBBY_GATE_PORT`,
    /// `CUBBY_GATE_PROTOCOL` ve `CUBBY_BENCH_JAVA` ister.
    #[tokio::test]
    #[ignore]
    async fn live_early_login_enters_a_real_server() {
        use tokio::io::{AsyncBufReadExt, BufReader};
        let env = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("{k} yok"));
        let port: u16 = env("CUBBY_GATE_PORT").parse().unwrap();
        let protocol: i32 = env("CUBBY_GATE_PROTOCOL").parse().unwrap();
        let mut java = tokio::process::Command::new(env("CUBBY_BENCH_JAVA"))
            .args(["-Xmx4096M", "-Dstdout.encoding=UTF-8", "-jar"])
            .args(["fabric-server-launch.jar", "nogui"])
            .current_dir(env("CUBBY_GATE_DIR"))
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .unwrap();
        let began = Instant::now();
        let state = Arc::new(Mutex::new(World::Opening));
        let mut lines = BufReader::new(java.stdout.take().unwrap()).lines();
        let ready = state.clone();
        tokio::spawn(async move {
            while let Ok(Some(line)) = lines.next_line().await {
                if line.contains("Done (") {
                    println!("sunucu hazır {:.1} sn", began.elapsed().as_secs_f32());
                    *ready.lock().unwrap() = World::Open(port);
                }
            }
        });

        // Oyun hemen gelir; ara paketler sık olsun ki birkaçı mutlaka yaşansın.
        let waits = Waits {
            ask: Duration::from_secs(2),
            ..WAITS
        };
        let mut tcp = game(state, waits).await;
        tcp.write_all(&login(protocol)).await.unwrap();
        let mut asked = 0;
        let first = loop {
            let body = frame(&mut tcp).await;
            if body[0] != 0x04 {
                break body;
            }
            asked += 1;
            tcp.write_all(&[3, 0x02, body[1], 0]).await.unwrap();
        };
        println!(
            "ilk yanıt 0x{:02x} · {:.1} sn · {asked} ara paket",
            first[0],
            began.elapsed().as_secs_f32()
        );
        assert!(asked > 0);
        // 0x03: sıkıştırma başlar; sonraki pakette açık uzunluk (0 = sıkıştırılmamış) durabilir.
        let mut done = first;
        if done[0] == 0x03 {
            done = frame(&mut tcp).await;
            if done[0] == 0 {
                done.remove(0);
            }
        }
        // Giriş tamam; geri çevrilseydi 0x00 ve bir mesaj gelirdi.
        assert_eq!(done[0], 0x02, "{}", String::from_utf8_lossy(&done));
        assert!(String::from_utf8_lossy(&done).contains("Steve"));
        java.stdin
            .take()
            .unwrap()
            .write_all(b"stop\n")
            .await
            .unwrap();
        let _ = tokio::time::timeout(Duration::from_secs(20), java.wait()).await;
    }

    #[test]
    fn keeps_the_saved_port_unless_busy() {
        let (held, port) = bind(None, &[]).unwrap();
        assert!(PORTS.contains(&port));
        let (_other, moved) = bind(Some(port), &[port]).unwrap();
        assert_ne!(moved, port);
        drop(held);
        assert_eq!(bind(Some(port), &[port]).unwrap().1, port);
    }
}
