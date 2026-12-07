const { mockSignscriptPage, mockScriptPage } = vi.hoisted(() => ({
  mockSignscriptPage: vi.fn(),
  mockScriptPage: vi.fn(),
}));

vi.mock('../signscript', () => ({ signscriptPage: mockSignscriptPage }));
vi.mock('../script', () => ({ scriptPage: mockScriptPage }));

import { navigateTo, router } from '../../router';

describe('router', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('invokes the matching route immediately when document is already loaded', () => {
    router();
    expect(mockSignscriptPage).toHaveBeenCalledTimes(1);
    expect(mockScriptPage).not.toHaveBeenCalled();
  });

  it('navigates cleanly to /game without waiting for DOMContentLoaded', () => {
    navigateTo('/game');
    expect(mockScriptPage).toHaveBeenCalledTimes(1);
  });

  it('logs an error on unknown routes', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    navigateTo('/does-not-exist');
    expect(errSpy).toHaveBeenCalledWith('Route not found');
    errSpy.mockRestore();
  });
});
