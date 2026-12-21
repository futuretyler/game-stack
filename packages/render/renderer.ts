/**
 * Draws one view. A renderer reads its view and never changes the game.
 * @template View What one frame shows.
 * @template Result The draw result, including a promise for asynchronous renderers.
 */
export type Renderer<View, Result = void> = Readonly<{ draw: (view: Readonly<View>) => Result }>;

/**
 * Mounts a renderer into a host that the platform provides, such as a page element or a canvas.
 * @template View What one frame shows.
 * @template Host Where the renderer mounts.
 * @template Result The draw result of the mounted renderer.
 */
export type RendererFactory<View, Host, Result = void> = (host: Host) => Promise<Renderer<View, Result>>;

/**
 * Draw a detached copy of the view returned by a pure projection.
 * @template State What the simulation holds.
 * @template View Plain data that supports structured cloning.
 * @template Result The renderer's return value, passed back to the caller.
 */
export const createPresenter =
  <State, View, Result = void>(renderer: Renderer<NoInfer<View>, Result>, project: (state: State) => View) =>
  (state: Readonly<State>): Result =>
    renderer.draw(structuredClone(project(state)));
