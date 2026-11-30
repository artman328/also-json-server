## Agreement

Thanks for your interest in contributing!

By contributing to this project, you agree to the following:

1. **Relicensing:** to support the project's sustainability and ensure its longevity, your contributions can be relicensed to any license.

2. **Ownership Rights:** You confirm you own the rights to your contributed code.

3. **Disagreement:** If you disagree with these terms, please create an issue instead. I'll handle the bug or feature request.

4. **Benefits for Contributors:** If your contribution is merged, you'll enjoy the same benefits as a sponsor for one year. This includes using the project in a company context, free of charge.

## License

This project is a fork of [json-server](https://github.com/typicode/json-server) and is distributed under the terms in [LICENSE](./LICENSE) ("Artman's Modified json-server License", use limitation: 2 users). Upstream copyright and license notices apply to the parts derived from json-server.

This doesn't apply to individuals, students, teachers or small teams that stay within the use limitation.

## Development

Requires Node.js >= 20.6.

```shell
npm install
npm run dev      # watch mode against fixtures/db.json
npm test         # node:test suite
npm run lint     # eslint + prettier, must be clean before a PR
npm run build    # emits lib/
```

The pre-commit hook runs `npm run lint && npm test`; a commit that fails either one is rejected.

Got questions or need support? Open an issue at
https://github.com/artman328/also-json-server/issues
