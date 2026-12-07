export function signscriptPage(): void {
    function getClientId(): string {
        let client_id = localStorage.getItem('client_id');
        if (!client_id) {
            client_id = 'client-' + Math.random().toString(36).slice(2, 13).padEnd(11, '0');
            localStorage.setItem('client_id', client_id);
        }
        return client_id;
    }

    const client_id = getClientId();

    document.querySelectorAll('input[name="client_id"], #client_id').forEach((element) => {
        if (element instanceof HTMLInputElement) {
            element.value = client_id;
        }
    });

    const attachFormValidation = (inputId: string) => {
        const input = document.getElementById(inputId) as HTMLInputElement | null;
        const form = input?.closest('form');
        if (!input || !form) return;
        form.addEventListener('submit', (event) => {
            const trimmed = input.value.trim();
            input.value = trimmed;
            if (!trimmed) {
                event.preventDefault();
            }
        });
    };

    attachFormValidation('username_signup');
    attachFormValidation('username_login');
}