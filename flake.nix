{
  description = "Bone: a tiling display of live web pages";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      for_all = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in {
      # Dev shell: Electron and Node from nixpkgs. The npm Electron binary
      # does not run on NixOS, so npm must never download it.
      devShells = for_all (pkgs: {
        default = pkgs.mkShell {
          packages = [ pkgs.electron pkgs.nodejs ];
          ELECTRON_SKIP_BINARY_DOWNLOAD = "1";
          ELECTRON_OVERRIDE_DIST_PATH = "${pkgs.electron}/bin";
        };

        # For `npm run dist:linux`: electron-builder's own fpm does not run on NixOS,
        # so the .deb is made with fpm from nixpkgs
        packaging = pkgs.mkShell {
          packages = [ pkgs.nodejs pkgs.fpm ];
          ELECTRON_SKIP_BINARY_DOWNLOAD = "1";
          USE_SYSTEM_FPM = "true";
        };
      });

      # Bone with Electron from nixpkgs. Only the runtime npm dependencies are installed.
      packages = for_all (pkgs: {
        default = pkgs.buildNpmPackage {
          pname = "bone";
          version = "2.0.0";

          src = pkgs.lib.fileset.toSource {
            root = ./.;
            fileset = pkgs.lib.fileset.unions [ ./package.json ./package-lock.json ./src ./assets ];
          };

          # Update after changing dependencies: nix run nixpkgs#prefetch-npm-deps package-lock.json
          npmDepsHash = "sha256-T2W30JZ71E5zdNi+kidlWhngoMXGMM6rg3W3FJeC3Jw=";
          dontNpmBuild = true;
          env.ELECTRON_SKIP_BINARY_DOWNLOAD = "1";
          nativeBuildInputs = [ pkgs.makeWrapper pkgs.copyDesktopItems ];

          desktopItems = [
            (pkgs.makeDesktopItem {
              name = "bone";
              exec = "bone %U";
              icon = "bone";
              desktopName = "Bone";
              comment = "A single window that tiles several live web pages";
              categories = [ "Network" "WebBrowser" ];
              startupWMClass = "bone";
            })
          ];

          installPhase = ''
            runHook preInstall

            # Keep only the runtime dependencies (Ghostery's adblocker). The electron package is
            # a peer dependency of it, but the Electron from nixpkgs is used instead.
            npm prune --omit=dev --omit=peer --no-save
            find node_modules -type d -empty -delete

            mkdir -p $out/lib/bone $out/share/pixmaps
            cp -r package.json src assets node_modules $out/lib/bone/
            cp assets/icon.png $out/share/pixmaps/bone.png
            makeWrapper ${pkgs.electron}/bin/electron $out/bin/bone --add-flags $out/lib/bone
            runHook postInstall
          '';

          meta = {
            description = "A single window that tiles several live web pages";
            homepage = "https://github.com/Merkoba/Bone";
            license = pkgs.lib.licenses.agpl3Only;
            mainProgram = "bone";
          };
        };
      });

      apps = for_all (pkgs: {
        default = {
          type = "app";
          program = "${self.packages.${pkgs.stdenv.hostPlatform.system}.default}/bin/bone";
          meta.description = "Start Bone";
        };
      });
    };
}
