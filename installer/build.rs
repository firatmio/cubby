fn main() {
    // Simge ve manifest (modern görünüm, yönetici izni istemez, DPI uyumu).
    println!("cargo:rerun-if-changed=installer.rc");
    println!("cargo:rerun-if-changed=app.manifest");
    embed_resource::compile("installer.rc", embed_resource::NONE)
        .manifest_required()
        .unwrap();
}
