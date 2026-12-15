const { renderResetForm } = require('../../views/resetPasswordPage');

describe('Reset password HTML', () => {
  test('does not reflect the reset token into the HTML document', () => {
    const token = '"><script>alert(1)</script>';
    const html = renderResetForm({
      token,
      nombre: 'Usuario',
      appName: 'Cultural Trip',
      minutosValidez: 30,
      frontendUrl: 'https://example.test'
    });

    expect(html).not.toContain(token);
    expect(html).not.toContain('id="token"');
    expect(html).toContain("fetch(window.location.pathname");
  });
});
