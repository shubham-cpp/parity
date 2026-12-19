{
  description = "Parity development shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      devShells = forAllSystems (
        system:
        let
          pkgs = import nixpkgs {
            inherit system;
            # MongoDB Community is SSPL licensed. Nothing else unfree is allowed.
            config.allowUnfreePredicate = pkg: nixpkgs.lib.getName pkg == "mongodb-ce";
          };
        in
        {
          default = pkgs.mkShellNoCC {
            packages = [
              pkgs.nodejs_24
              pkgs.pnpm
              pkgs.mongodb-ce
              pkgs.mongosh
              pkgs.gitleaks
            ];

            # @playwright/test in package.json must match playwright-driver exactly.
            # The tests only use headless Chromium and record no video.
            PLAYWRIGHT_BROWSERS_PATH = "${
              pkgs.playwright-driver.browsers.override {
                withChromium = false;
                withFirefox = false;
                withWebkit = false;
                withFfmpeg = false;
              }
            }";
            PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
            PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
          };
        }
      );
    };
}
