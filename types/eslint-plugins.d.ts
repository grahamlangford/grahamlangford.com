// Neither plugin ships types. DefinitelyTyped's jsx-a11y package depends on
// ESLint 9, which would install a second ESLint beside this repo's 10.
declare module "eslint-plugin-jsx-a11y" {
  import type { ESLint, Linter } from "eslint";
  const plugin: ESLint.Plugin & {
    flatConfigs: Record<"recommended" | "strict", Linter.Config>;
  };
  export default plugin;
}

declare module "eslint-plugin-no-unsanitized" {
  import type { ESLint, Linter } from "eslint";
  const plugin: ESLint.Plugin & {
    configs: Record<"recommended", Linter.Config>;
  };
  export default plugin;
}
