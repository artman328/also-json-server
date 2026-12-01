## Contributing

Thanks for your interest in contributing!

By opening a pull request you agree to the following:

1. **License of contributions:** your contribution is licensed under the MIT
   License, the same terms as the rest of the project (see
   [LICENSE](./LICENSE)). No copyright assignment is required — you keep your
   copyright, and the MIT notice covers the code.

2. **Ownership:** you confirm you own the rights to the code you contribute, or
   that it is already available under a compatible license.

3. **Disagreement:** if you disagree with these terms, open an issue instead and
   describe the bug or feature request. You don't have to send code.

## License

MIT. See [LICENSE](./LICENSE).

This project is a fork of [json-server](https://github.com/typicode/json-server),
which is MIT licensed as well. The upstream copyright notice is kept in
[LICENSE](./LICENSE), as MIT requires for the parts derived from it.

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
