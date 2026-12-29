import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { QuickActionsDrawer } from './QuickActionsDrawer';
import { OverlayErrorBoundary } from './OverlayErrorBoundary';

describe('QuickActionsDrawer Base UI hierarchy regression', () => {
  it('renders Drawer.VirtualKeyboardProvider inside Drawer.Root without Base UI error #27', () => {
    expect(() =>
      renderToStaticMarkup(
        <QuickActionsDrawer
          open={false}
          onOpenChange={vi.fn()}
          onSelectAction={vi.fn()}
        />
      )
    ).not.toThrow();

    expect(() =>
      renderToStaticMarkup(
        <QuickActionsDrawer
          open
          onOpenChange={vi.fn()}
          onSelectAction={vi.fn()}
        />
      )
    ).not.toThrow();
  });

  it('OverlayErrorBoundary renders children cleanly and defines error state transition', () => {
    const html = renderToStaticMarkup(
      <OverlayErrorBoundary fallbackLabel="Closed safely" dismissLabel="Close">
        <span>ok</span>
      </OverlayErrorBoundary>
    );
    expect(html).toContain('ok');
    expect(OverlayErrorBoundary.getDerivedStateFromError()).toEqual({ hasError: true });
  });
});
