# KnowledgeSources の Raycast 拡張

Mac の Raycast で、KnowledgeSources のソースを探して開く。データファイルは読むだけで、書き換えない。Raycast のストアには公開していない。

## 入れ方

Raycast 2.0 以降と、Node.js 22.22.2 以上が要る。Raycast へのサインインは要らない。

1. `node -v` で版を確かめる。足りなければ、新しい版に切り替える（fnm なら `fnm use <版>`。Mac に直接入れた版を使うなら `fnm use system`）。
2. リポジトリの `raycast/` で、次を順に実行する。

   ```bash
   npm ci
   ```

   ```bash
   npm run dev
   ```

3. Raycast に「ソースを開く」が出たら、`Ctrl + C` で止める。止めたあとも使える。`ks` でも見つかる。

## データファイルの選び方

初めて開くと、データファイルを聞かれる。Googleドライブの中の `knowledge-sources.json` を選ぶ。

- 名前に日付や `auto` が付いたファイルは控えなので、選んでも読まない。
- 一覧の見出しの「データの更新」が古いままなら、同じ名前の古いコピーを選んでいるかもしれない。⌘K の「データファイルを選び直す」で選び直す。

## コードを直したあとの入れ直し方

`raycast/` でもう一度 `npm run dev` を実行し、Raycast に出たら `Ctrl + C` で止める。`../src/` のデータの形式や検索の関数を直したときも、入れ直すまで拡張には反映されない。

## 確かめ方

型の検査は、リポジトリのルートでも `npm ci` をし、`npm run dev` を1回動かしてから（設定の型が自動で作られる）、`raycast/` で行う。

```bash
npx tsc --noEmit
```

テストは、ルートの `npm test` に含まれる。`raycast/node_modules` が無くても通るように、テストから `@raycast/api` を読み込まない。
