# CardGeneratorFrontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 20.3.7.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Tests

Unit tests run in [Vitest](https://vitest.dev) and live next to the code as `*.spec.ts`:

```bash
npm test
```

Browser tests run in [Playwright](https://playwright.dev) and live in `e2e/`. They start the app themselves. Install the browser once first:

```bash
npx playwright install chromium
npm run e2e
```

Both run on every pull request. Test invalid input as well as the normal case. A test marked `test.fail` describes a known bug: it reports an error once the bug is fixed, so that you remember to remove the mark.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
