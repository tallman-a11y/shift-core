// Metro / React Native module scope. The shell resolves optional native modules with a
// literal require("<name>") so Metro bundles them statically while the call stays lazy.
declare function require(id: string): unknown;
