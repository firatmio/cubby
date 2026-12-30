//! Modem üzerinden doğrudan bağlantı: UPnP ile port açma + CGNAT tespiti.

use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::time::Duration;

use igd_next::aio::Gateway;
use igd_next::aio::tokio::{Tokio, search_gateway};
use igd_next::{
    AddAnyPortError, AddPortError, GetExternalIpError, PortMappingProtocol, RequestError,
    SearchOptions,
};

/// Eşlemenin modemde kalma süresi; `RENEW_EVERY`'de bir yenilenir.
pub const LEASE_SECS: u32 = 60 * 60;
pub const RENEW_EVERY: Duration = Duration::from_secs(30 * 60);

const DESCRIPTION: &str = "Cubby";
const PUBLIC_IP_URLS: [&str; 2] = ["https://api.ipify.org", "https://icanhazip.com"];

/// Kullanıcıya gösterilecek, sade dilde neden.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DirectError {
    /// Modem UPnP'ye yanıt vermedi (kapalı ya da desteklemiyor).
    NoGateway,
    /// Modem isteği reddetti.
    Refused,
    /// İnternet sağlayıcı ortak IP kullanıyor; içeriden port açmak işe yaramaz.
    Cgnat,
    /// Modemin önünde bir modem daha var: port yalnız içteki modemde açılıyor.
    DoubleNat,
    Other(String),
}

impl DirectError {
    /// Arayüzün ipucunu seçmesi için tür.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::NoGateway => "noGateway",
            Self::Refused => "refused",
            Self::Cgnat => "cgnat",
            Self::DoubleNat => "doubleNat",
            Self::Other(_) => "other",
        }
    }

    pub fn message(&self) -> String {
        match self {
            Self::NoGateway => {
                tx!(
                    "Modemin bu teknolojiyi (UPnP) desteklemiyor ya da ayarı kapalı.",
                    "Your router doesn't support this (UPnP), or it's turned off."
                )
            }
            Self::Refused => tx!(
                "Modemin port açma isteğini reddetti.",
                "Your router refused the port-opening request."
            ),
            Self::Cgnat => {
                tx!(
                    "İnternet sağlayıcın ortak IP kullanıyor (CGNAT); doğrudan bağlantı mümkün değil.",
                    "Your internet provider uses a shared IP (CGNAT); a direct connection isn't possible."
                )
            }
            Self::DoubleNat => tx!(
                "Modeminin önünde bir modem daha var (çift NAT); port yalnız içtekinde açılabiliyor.",
                "There's another router in front of yours (double NAT); the port only opens on the inner one."
            ),
            Self::Other(e) => tx!(
                "Doğrudan bağlantı kurulamadı: {e}",
                "Couldn't set up a direct connection: {e}"
            ),
        }
    }
}

/// Sanal ağ kartları (VPN, WSL, Hyper-V, VirtualBox…): modemin ağında değiller.
fn is_virtual(name: &str) -> bool {
    let n = name.to_lowercase();
    [
        "vethernet",
        "wsl",
        "hyper-v",
        "virtualbox",
        "vmware",
        "vbox",
        "tap",
        "tun",
        "wireguard",
        "zerotier",
        "tailscale",
        "hamachi",
        "radmin",
        "openvpn",
        "nordlynx",
        "loopback",
        "docker",
    ]
    .iter()
    .any(|v| n.contains(v))
}

/// Sunucuya yönlendirilecek yerel adres: modemle (ağ geçidiyle) aynı /24'teki kart; yoksa sanal
/// olmayan ilk özel adres. `ifaces`: (kart adı, IPv4).
pub fn pick_local(gateway: Option<Ipv4Addr>, ifaces: &[(String, Ipv4Addr)]) -> Option<Ipv4Addr> {
    let usable = || {
        ifaces
            .iter()
            .filter(|(_, ip)| !ip.is_loopback() && !ip.is_link_local())
    };
    if let Some(gw) = gateway {
        let net = |ip: &Ipv4Addr| ip.octets()[..3] == gw.octets()[..3];
        if let Some((_, ip)) = usable().find(|(_, ip)| net(ip)) {
            return Some(*ip);
        }
    }
    usable()
        .find(|(name, ip)| !is_virtual(name) && ip.is_private())
        .or_else(|| usable().find(|(name, _)| !is_virtual(name)))
        .map(|(_, ip)| *ip)
}

/// Aynı ağdaki arkadaşın deneyebileceği adresler: sanal olmayan kartların özel IPv4'leri.
pub fn lan_ips(ifaces: &[(String, Ipv4Addr)]) -> Vec<Ipv4Addr> {
    let mut out: Vec<Ipv4Addr> = Vec::new();
    for (name, ip) in ifaces {
        if ip.is_private() && !is_virtual(name) && !out.contains(ip) {
            out.push(*ip);
        }
    }
    out.truncate(crate::invite::MAX_LAN);
    out
}

/// Bu bilgisayarın IPv4 kartları.
pub fn local_ifaces() -> Vec<(String, Ipv4Addr)> {
    local_ip_address::list_afinet_netifas()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(name, ip)| match ip {
            IpAddr::V4(v4) => Some((name, v4)),
            IpAddr::V6(_) => None,
        })
        .collect()
}

/// Modemde açılmış bir port.
pub struct Mapping {
    gateway: Gateway<Tokio>,
    local: SocketAddrV4,
    pub external_port: u16,
    pub public: SocketAddrV4,
}

/// Özel, CGNAT (100.64/10) ya da yönlendirilemeyen adres mi? Modemin "dış" IP'si böyleyse arada bir NAT daha var.
pub fn is_shared_or_private(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_unspecified()
        || (a == 100 && (64..128).contains(&b))
}

/// Modemin bildirdiği dış IP ile internetten görünen IP aynı ve gerçek bir adres mi?
pub fn classify(
    gateway_ip: Ipv4Addr,
    public_ip: Option<Ipv4Addr>,
) -> Result<Ipv4Addr, DirectError> {
    // Modemin dış adresi ev ağı adresiyse önünde bir modem daha var; 100.64/10 ise sağlayıcının NAT'ı.
    if gateway_ip.is_private() {
        return Err(DirectError::DoubleNat);
    }
    if is_shared_or_private(gateway_ip) {
        return Err(DirectError::Cgnat);
    }
    match public_ip {
        Some(p) if p != gateway_ip => Err(DirectError::Cgnat),
        _ => Ok(gateway_ip),
    }
}

async fn public_ip(http: &reqwest::Client) -> Option<Ipv4Addr> {
    for url in PUBLIC_IP_URLS {
        let Ok(res) = http.get(url).timeout(Duration::from_secs(5)).send().await else {
            continue;
        };
        if let Ok(text) = res.text().await
            && let Ok(ip) = text.trim().parse()
        {
            return Some(ip);
        }
    }
    None
}

/// Modemi aramak için kullanılacak yerel adresler: önce gerçek (sanal olmayan, özel) kartlar,
/// en sonda "herhangi biri". 0.0.0.0'dan atılan çoklu yayın, Windows'ta Hyper-V ya da Npcap gibi
/// sanal bir karttan çıkabiliyor; modem isteği hiç görmüyor.
pub fn search_addrs(ifaces: &[(String, Ipv4Addr)]) -> Vec<Ipv4Addr> {
    let mut out: Vec<Ipv4Addr> = Vec::new();
    let usable = ifaces
        .iter()
        .filter(|(name, ip)| !ip.is_loopback() && !ip.is_link_local() && !is_virtual(name));
    let (private, other): (Vec<_>, Vec<_>) = usable.partition(|(_, ip)| ip.is_private());
    for (_, ip) in private.into_iter().chain(other) {
        if !out.contains(ip) {
            out.push(*ip);
        }
    }
    out.push(Ipv4Addr::UNSPECIFIED);
    out
}

/// Modemin yanıtında dış adres boş mu.
fn empty_external_ip(body: &str) -> bool {
    let b = body.replace(char::is_whitespace, "");
    b.contains("<NewExternalIPAddress></NewExternalIPAddress>")
        || b.contains("<NewExternalIPAddress/>")
}

async fn gateway() -> Result<Gateway<Tokio>, DirectError> {
    // Hepsi aynı anda denenir; ilk bulan kazanır.
    let searches = search_addrs(&local_ifaces()).into_iter().map(|ip| {
        let mut options = SearchOptions::default();
        options.timeout = Some(Duration::from_secs(4));
        options.bind_addr = (IpAddr::V4(ip), 0).into();
        Box::pin(async move {
            search_gateway(options).await.map_err(|e| {
                background!("upnp: {ip} üzerinden modem bulunamadı: {e}");
            })
        })
    });
    futures_util::future::select_ok(searches)
        .await
        .map(|(gw, _)| gw)
        .map_err(|_| DirectError::NoGateway)
}

fn add_port_error(e: AddPortError) -> DirectError {
    match e {
        AddPortError::ActionNotAuthorized | AddPortError::PortInUse => DirectError::Refused,
        e => DirectError::Other(e.to_string()),
    }
}

async fn add(
    gw: &Gateway<Tokio>,
    local: SocketAddrV4,
    external_port: u16,
) -> Result<(), AddPortError> {
    let addr = SocketAddr::V4(local);
    match gw
        .add_port(
            PortMappingProtocol::TCP,
            external_port,
            addr,
            LEASE_SECS,
            DESCRIPTION,
        )
        .await
    {
        // Bazı modemler yalnız süresiz eşleme kabul eder.
        Err(AddPortError::OnlyPermanentLeasesSupported) => {
            gw.add_port(
                PortMappingProtocol::TCP,
                external_port,
                addr,
                0,
                DESCRIPTION,
            )
            .await
        }
        r => r,
    }
}

/// Sunucu portunu modemde açar. Aynı dış port doluysa modemin verdiği başka bir porta düşer.
pub async fn open(http: &reqwest::Client, port: u16) -> Result<Mapping, DirectError> {
    let gw = gateway().await?;
    let gw_ip = match gw.addr.ip() {
        IpAddr::V4(v4) => Some(v4),
        IpAddr::V6(_) => None,
    };
    let local_ip = pick_local(gw_ip, &local_ifaces()).ok_or_else(|| {
        DirectError::Other(tx!(
            "bu bilgisayarın yerel ağ adresi bulunamadı",
            "couldn't find this computer's local network address"
        ))
    })?;
    let gateway_ip = match gw.get_external_ip().await {
        Ok(IpAddr::V4(ip)) => ip,
        Ok(IpAddr::V6(_)) => {
            return Err(DirectError::Other(tx!(
                "modem IPv6 dış adres bildirdi",
                "the router reported an IPv6 external address"
            )));
        }
        // MiniUPnPd, dış adresi özel bir adresse (önünde başka modem varsa) boş döner.
        Err(GetExternalIpError::RequestError(RequestError::InvalidResponse(body)))
            if empty_external_ip(&body) =>
        {
            return Err(DirectError::DoubleNat);
        }
        Err(e) => return Err(DirectError::Other(e.to_string())),
    };
    let ip = classify(gateway_ip, public_ip(http).await)?;

    let local = SocketAddrV4::new(local_ip, port);
    let external_port = match add(&gw, local, port).await {
        Ok(()) => port,
        Err(AddPortError::PortInUse) => gw
            .add_any_port(
                PortMappingProtocol::TCP,
                SocketAddr::V4(local),
                LEASE_SECS,
                DESCRIPTION,
            )
            .await
            .map_err(|e| match e {
                AddAnyPortError::ActionNotAuthorized | AddAnyPortError::NoPortsAvailable => {
                    DirectError::Refused
                }
                e => DirectError::Other(e.to_string()),
            })?,
        Err(e) => return Err(add_port_error(e)),
    };

    Ok(Mapping {
        gateway: gw,
        local,
        external_port,
        public: SocketAddrV4::new(ip, external_port),
    })
}

impl Mapping {
    pub async fn renew(&self) -> Result<(), DirectError> {
        add(&self.gateway, self.local, self.external_port)
            .await
            .map_err(add_port_error)
    }

    pub async fn close(self) {
        let _ = self
            .gateway
            .remove_port(PortMappingProtocol::TCP, self.external_port)
            .await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(s: &str) -> Ipv4Addr {
        s.parse().unwrap()
    }

    #[test]
    fn shared_and_private_ranges() {
        for s in [
            "10.0.0.1",
            "172.16.5.4",
            "192.168.1.1",
            "100.64.0.1",
            "100.127.255.254",
            "127.0.0.1",
            "169.254.1.1",
        ] {
            assert!(is_shared_or_private(ip(s)), "{s}");
        }
        for s in ["188.119.44.224", "100.63.255.255", "100.128.0.1", "8.8.8.8"] {
            assert!(!is_shared_or_private(ip(s)), "{s}");
        }
    }

    #[test]
    fn classify_detects_cgnat() {
        // Modemin dış adresi ev ağı adresi: önünde bir modem daha var.
        assert_eq!(
            classify(ip("192.168.1.5"), Some(ip("188.119.44.224"))),
            Err(DirectError::DoubleNat)
        );
        assert_eq!(
            classify(ip("100.70.1.2"), Some(ip("188.119.44.224"))),
            Err(DirectError::Cgnat)
        );
        assert_eq!(
            classify(ip("88.1.2.3"), Some(ip("188.119.44.224"))),
            Err(DirectError::Cgnat)
        );
        assert_eq!(
            classify(ip("188.119.44.224"), Some(ip("188.119.44.224"))),
            Ok(ip("188.119.44.224"))
        );
        // Dış IP öğrenilemediyse modemin söylediğine güvenilir.
        assert_eq!(
            classify(ip("188.119.44.224"), None),
            Ok(ip("188.119.44.224"))
        );
    }

    #[test]
    fn empty_external_ip_means_double_nat() {
        // TP-Link (MiniUPnPd 2.2.2), operatör modeminin arkasında.
        let body = "<?xml version=\"1.0\"?>\n<s:Envelope><s:Body><u:GetExternalIPAddressResponse>\
                    <NewExternalIPAddress></NewExternalIPAddress></u:GetExternalIPAddressResponse>\
                    </s:Body></s:Envelope>";
        assert!(empty_external_ip(body));
        assert!(empty_external_ip("<NewExternalIPAddress />"));
        assert!(!empty_external_ip(
            "<NewExternalIPAddress>88.1.2.3</NewExternalIPAddress>"
        ));
    }

    #[test]
    fn search_skips_virtual_cards_and_ends_with_any() {
        let ifaces = vec![
            (
                "vEthernet (Default Switch)".to_string(),
                Ipv4Addr::new(172, 27, 192, 1),
            ),
            (
                "Npcap Loopback Adapter".to_string(),
                Ipv4Addr::new(169, 254, 188, 223),
            ),
            ("Ethernet".to_string(), Ipv4Addr::new(192, 168, 0, 195)),
            (
                "Loopback Pseudo-Interface 1".to_string(),
                Ipv4Addr::LOCALHOST,
            ),
        ];
        assert_eq!(
            search_addrs(&ifaces),
            vec![Ipv4Addr::new(192, 168, 0, 195), Ipv4Addr::UNSPECIFIED]
        );
    }

    #[test]
    fn local_address_follows_the_router() {
        let ifaces = vec![
            ("vEthernet (WSL)".to_string(), ip("172.20.16.1")),
            ("NordLynx".to_string(), ip("10.5.0.2")),
            ("Wi-Fi".to_string(), ip("192.168.1.34")),
            ("Loopback".to_string(), ip("127.0.0.1")),
        ];
        // Modemle aynı ağdaki kart.
        assert_eq!(
            pick_local(Some(ip("192.168.1.1")), &ifaces),
            Some(ip("192.168.1.34"))
        );
        // Modem bilinmiyorsa sanal olmayan özel adres.
        assert_eq!(pick_local(None, &ifaces), Some(ip("192.168.1.34")));
        assert_eq!(pick_local(Some(ip("10.0.0.1")), &[]), None);
    }

    /// Bu makinenin modemiyle gerçek deneme: port açar, gösterir, kapatır.
    #[tokio::test]
    #[ignore]
    async fn live_upnp() {
        let http = reqwest::Client::new();
        match open(&http, 25599).await {
            Ok(m) => {
                println!("açıldı: {}", m.public);
                m.renew().await.unwrap();
                m.close().await;
            }
            Err(e) => println!("olmadı: {}", e.message()),
        }
    }
}
