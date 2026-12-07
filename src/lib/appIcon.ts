/**
 * アプリ内に出すアイコン（ヘッダー・サイドバー／ドロワー・ログイン画面。仕様書 v16 5.4）。
 * v27: PWA のアイコン（icon-512／192／180.png）は扉を 78% に縮めた版（v26）にしたが、アプリ内は前の版（X1c、v16〜v25 の icon-192.png）の
 * まま（2026-12-07 本人決定）。そのため専用のファイル public/app-icon.png（192px）を置いた
 */
export const APP_ICON = `${import.meta.env.BASE_URL}app-icon.png`
