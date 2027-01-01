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

## Tabletop Simulator

**Export to TTS** makes a deck for [Tabletop Simulator](https://www.tabletopsimulator.com) from the cards of the open canvas. Choose the number of copies of each card (0 leaves it out), a card back, and the folder or web address where the images will be. Then:

1. Move the downloaded images to that place, without renaming them.
2. Move the downloaded `.json` file to `Documents/My Games/Tabletop Simulator/Saves/Saved Objects`.
3. In the game, spawn the deck from Objects > Saved Objects.

Images in a local folder are visible only to the person hosting the game. For multiplayer, host the images on the web and export with that address. You can also spawn the deck from the local folder, upload the files with Modding > Cloud Manager in the game, and save the deck again. The app itself uploads nothing.

Scripts and AI agents can do the same with `cardGenerator.export_tts`, see `public/llms.txt`.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
