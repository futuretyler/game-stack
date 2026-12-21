/**
 * Draws one view of the game. A renderer reads its view and never changes the game.
 * @template View What the game shows in one frame.
 */
export type Renderer<View> = Readonly<{ draw: (view: Readonly<View>) => void }>;

/**
 * Mounts a renderer into a page element.
 * @template View What the game shows in one frame.
 */
export type RendererFactory<View> = (host: HTMLElement) => Promise<Renderer<View>>;
