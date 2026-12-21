/**
 * Draws one view. A renderer reads its view and never changes the game.
 * @template View What one frame shows.
 */
export type Renderer<View> = Readonly<{ draw: (view: Readonly<View>) => void }>;

/**
 * Mounts a renderer into a host that the platform provides, such as a page element or a canvas.
 * @template View What one frame shows.
 * @template Host Where the renderer mounts.
 */
export type RendererFactory<View, Host> = (host: Host) => Promise<Renderer<View>>;
