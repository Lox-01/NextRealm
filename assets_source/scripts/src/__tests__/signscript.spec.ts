import { signscriptPage } from '../signscript';

describe('signscriptPage', () => {
  const clientId = 'client-njlxmlu92zo';

  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = `
      <form action="/signup" method="POST">
        <input type="text" name="username" id="username_signup" />
        <input type="hidden" name="client_id" id="client_id_signup" />
        <button type="submit">Sign Up</button>
      </form>
      <form action="/login" method="POST">
        <input type="text" name="username" id="username_login" />
        <input type="hidden" name="client_id" id="client_id_login" />
        <button type="submit">Login</button>
      </form>
    `;
  });

  it('generates a client_id if not already present in localStorage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});

    signscriptPage();

    expect(setItemSpy).toHaveBeenCalledWith(
      'client_id',
      expect.stringMatching(/^client-[a-z0-9]{11}$/),
    );
  });

  it('sets the client_id value in all client_id inputs', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(clientId);

    signscriptPage();

    const signupCid = document.getElementById('client_id_signup') as HTMLInputElement;
    const loginCid = document.getElementById('client_id_login') as HTMLInputElement;
    expect(signupCid.value).toBe(clientId);
    expect(loginCid.value).toBe(clientId);
  });

  it('prevents empty username submissions and trims non-empty usernames', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(clientId);
    signscriptPage();

    const signupInput = document.getElementById('username_signup') as HTMLInputElement;
    const signupForm = signupInput.closest('form')!;

    signupInput.value = '   ';
    const emptyEvent = new Event('submit', { cancelable: true });
    signupForm.dispatchEvent(emptyEvent);
    expect(emptyEvent.defaultPrevented).toBe(true);

    const loginInput = document.getElementById('username_login') as HTMLInputElement;
    const loginForm = loginInput.closest('form')!;
    loginInput.value = '  alice  ';
    const validEvent = new Event('submit', { cancelable: true });
    loginForm.dispatchEvent(validEvent);
    expect(validEvent.defaultPrevented).toBe(false);
    expect(loginInput.value).toBe('alice');
  });
});
