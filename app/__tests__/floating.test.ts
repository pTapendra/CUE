// The app has no Node types; these are the few file calls this test needs.
declare const __dirname: string;
const { readdirSync, readFileSync, statSync } = jest.requireActual<{
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { isDirectory(): boolean };
}>('fs');
const join = (...parts: string[]) => parts.join('/');

/**
 * The app's own floating controls must never cover content. The only ones are the + button (AddButton)
 * and the toast. Any screen that shows the + button pads its scrolling content by ADD_BUTTON_CLEARANCE,
 * and nothing else in the screens floats over content.
 *
 * (The gear button seen on the phone in Expo Go is Expo Go's own developer-tools button, drawn by Expo Go
 * over every app; it isn't part of Cue and doesn't exist in a release build.)
 */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

const screens = sources(join(__dirname, '..', 'src', 'screens'));

describe('floating controls', () => {
  it('pads every screen that shows the + button so the button never covers its last row', () => {
    const withAdd = screens.filter((f) => readFileSync(f, 'utf8').includes('<AddButton'));
    expect(withAdd.length).toBeGreaterThan(0);
    for (const file of withAdd) expect([file, readFileSync(file, 'utf8').includes('ADD_BUTTON_CLEARANCE')]).toEqual([file, true]);
  });

  it('has no other floating element on a screen, apart from lines and blocks drawn inside the time grid', () => {
    const floating = screens.filter((f) => !f.endsWith('TimeGrid.tsx') && /position:\s*'absolute'/.test(readFileSync(f, 'utf8')));
    expect(floating).toEqual([]);
  });
});
