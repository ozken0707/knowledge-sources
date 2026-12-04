# KnowledgeSources（knowledge-sources）

知識・勉強ソースへの「入り口」をまとめる Web アプリ（PWA）。データは Google Drive 上の JSON ファイル1つに保存します。

- React + TypeScript + Vite / GitHub Pages で配信（ハッシュ形式のルーティング）
- 開発: `npm install` → `npm run dev`（開発時はメモリ上のデータで動きます。`?sample` で見本データ）
- テスト: `npm test`
- 環境変数は `.env.example` を参照。実値は `.env.local`（リポジトリに入れない）か、GitHub Actions の Variables から渡します。
