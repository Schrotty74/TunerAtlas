/* SystemJS module definition */
declare const nodeModule: NodeModule;
interface NodeModule {
  id: string;
}

declare module '*.sh' {
  const content: string;
  export default content;
}
