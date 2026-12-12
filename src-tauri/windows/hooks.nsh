; Cubby'nin NSIS kurulumuna ekler (tauri.conf.json → bundle.windows.nsis.installerHooks).
;
; Windows'un "Uygulamalar" listesinden kaldırınca Cubby'nin kendi kaldırma ekranı açılsın: UninstallString
; CubbyUninstall.exe'ye çevrilir. Kaldırma işini yine NSIS yapar; CubbyUninstall.exe onu arka planda
; sessizce çalıştırır. Tauri kurulumu eski sürümü kaldırırken UninstallString'i NSIS argümanlarıyla
; (/UPDATE, _?=) çağırır; CubbyUninstall.exe bunları olduğu gibi uninstall.exe'ye iletip bekler.
; QuietUninstallString doğrudan NSIS'e gider (sessiz kaldırma araçları için).

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\CubbyUninstall.exe$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "QuietUninstallString" "$\"$INSTDIR\uninstall.exe$\" /S"
!macroend
