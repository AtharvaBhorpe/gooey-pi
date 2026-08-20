# Custom Linux release

Build the side-by-side custom package without changing the upstream package
identity in source:

```bash
PATH="/home/ub26/.cache/gooey-pi-toolchain/node_modules/node/bin:/home/ub26/.cache/gooey-pi-toolchain/node_modules/.bin:$PATH" \
npx electron-builder --linux AppImage deb --x64 --publish never \
  --config.productName='GooeyPi Custom' \
  --config.appId=app.gooeypi.custom.desktop \
  --config.extraMetadata.name=gooeypi-custom \
  --config.extraMetadata.desktopName=gooeypi-custom.desktop \
  --config.linux.executableName=gooeypi-custom \
  --config.linux.artifactName='GooeyPi-Custom-${version}-linux-${arch}.${ext}' \
  --config.directories.output=release/ubuntu-custom-side-by-side-x64
```

The resulting package installs alongside the original `gooeypi` package:

- Package: `gooeypi-custom`
- Product: `GooeyPi Custom`
- Executable: `gooeypi-custom`
- Desktop entry: `gooeypi-custom.desktop`
- App ID: `app.gooeypi.custom.desktop`

The custom build uses a separate application identity and should use a
separate application-data directory before public distribution. Do not claim
it is an official GooeyPi release.
