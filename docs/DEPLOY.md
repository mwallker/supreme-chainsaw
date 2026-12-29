# Publishing the game

`npm run build` writes the finished game to `dist/`: about 175 files and 5 MB, with `index.html` at the top and only relative
paths, so it works on any static host over HTTPS. Look at it before publishing:

```sh
npm ci
npm run build
npm run preview    # http://localhost:8081
```

## Cloudflare Pages

Choose the way before making the project: one made by upload cannot be connected to Git later, a new project is needed for that.

### From GitHub: every push to `main` publishes

1. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) and select **Create application**.
2. At the bottom follow the link to Pages, then select **Import an existing Git repository**.
3. Sign in to GitHub, select this repository and **Begin setup**.
4. Fill in:
   - Project name: becomes the address, `<name>.pages.dev`
   - Production branch: `main`
   - Framework preset: none
   - Build command: `npm run build`
   - Build output directory: `dist`
5. Select **Save and Deploy**.

Node.js 22, the default there, is what the build was made with. Other branches get a preview address of their own.

### By hand, without GitHub

Under **Create application** > **Get started** > **Drag and drop your files**, name the project, drop the folder `dist` and
deploy. For the next version select **Create a new deployment** in the project. Or from the command line:

```sh
npx wrangler login
npx wrangler pages deploy dist
```

### Good to know

- `dist/_headers` sets the caching: files in `assets/` are kept for good, because their names change with their content.
- Cloudflare now recommends Workers with static assets for new projects. Pages still works; these steps are for Pages.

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
