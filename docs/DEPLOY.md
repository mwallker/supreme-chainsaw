# Publishing the game

`npm run build` writes the finished game to `dist/`: about 155 files and 5 MB, with `index.html` at the top and only relative
paths, so it works on any static host over HTTPS. Look at it before publishing:

```sh
npm ci
npm run build
npm run preview    # http://localhost:8081
```

## Cloudflare

The page is a Worker with static assets, named `supreme-chainsaw`. `wrangler.jsonc` in the root makes it upload `dist/` and
nothing else.

### From GitHub: every push to `main` publishes

In the dashboard open **Workers & Pages** > `supreme-chainsaw` > **Settings** > **Build**:

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Root directory: `/`
- **Branch control**: production branch `main`, and untick the builds of other branches, so pull requests build nothing.

### By hand

```sh
npm run build
npx wrangler login
npx wrangler deploy
```

`dist/_headers` sets the caching: files in `assets/` are kept for good, because their names change with their content.

## itch.io

1. Build, then pack the **contents** of `dist`, so that `index.html` is at the top of the archive:

   ```sh
   cd dist && zip -r ../ember_wake.zip . && cd ..
   ```

2. On itch.io create a project, set **Kind of project** to **HTML**, upload the archive and tick **This file will be played in the browser**.
3. Turn on the fullscreen button and save. The page stays a draft until its visibility is set to public.

The game runs in a frame there, so the invite links of a multiplayer game do not lead back to it; friends join with the room code.

## Multiplayer

It works without a server of ours: players connect to each other directly. For that the page loads PeerJS from unpkg.com and uses its
public service, so both must be reachable, and players behind strict networks may fail to connect. For them there is a relay to deploy
on Cloudflare, see [NETWORK.md](NETWORK.md).

## What the build does

`tools/build.mjs` makes one minified script and one style sheet for the page. Of the code of single biomes it takes only what the locations in `js/data/levels.js` need. It leaves out code that nothing calls, compresses the images to WebP and puts a hash in the names of files, so browsers keep them until they change. The sources are never changed. `npm run build -- vfx-showroom.html` builds the showroom too, to check the build with it.

An image that the HUD finds by an id (items, skills, heroes) must lie in a folder listed in `BY_ID` in `tools/build.mjs`, and a new worker needs a name ending in `-thread.js`. The build stops with an error when it meets something it cannot place.
