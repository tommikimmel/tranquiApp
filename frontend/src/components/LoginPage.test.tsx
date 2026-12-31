import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from './LoginPage'
import { api } from '../api/api'

const { showAlertMock } = vi.hoisted(() => ({ showAlertMock: vi.fn() }))

vi.mock('../context/AlertContext', () => ({
  useAlert: () => ({ showAlert: showAlertMock }),
}))

vi.mock('../api/api', () => ({
  api: {
    login: vi.fn(),
    register: vi.fn(),
    verifyEmail: vi.fn(),
    resendCode: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
    loginGoogle: vi.fn(),
    getSubscriptionPlans: vi.fn().mockResolvedValue([]),
  },
}))

function renderLoginPage() {
  const onLoginSuccess = vi.fn()
  const onBack = vi.fn()
  render(<LoginPage onLoginSuccess={onLoginSuccess} onBack={onBack} />)
  return { onLoginSuccess, onBack }
}

// The Login tab renders two buttons with the exact same accessible name "Iniciar Sesión": the
// login/register tab toggle (type="button") and the form's own submit button. Disambiguate by
// picking the submit one whenever we mean "actually submit the login form".
function getLoginSubmitButton() {
  const candidates = screen.getAllByRole('button', { name: 'Iniciar Sesión' })
  const submitBtn = candidates.find((b) => b.getAttribute('type') === 'submit')
  if (!submitBtn) throw new Error('Login submit button not found')
  return submitBtn
}

describe('LoginPage', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    localStorage.clear()
  })

  describe('Login tab', () => {
    it('submits valid credentials, stores the user and calls onLoginSuccess', async () => {
      const user = userEvent.setup()
      const fakeUser = { id: 1, nombre: 'Ana', rol: 'PACIENTE', email: 'ana@test.com' }
      ;vi.mocked(api.login).mockResolvedValueOnce(fakeUser)
      const { onLoginSuccess } = renderLoginPage()

      await user.type(screen.getByLabelText('Email'), 'Ana@Test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'Sup3rSecret')
      await user.click(getLoginSubmitButton())

      await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledWith(fakeUser))
      expect(api.login).toHaveBeenCalledWith({ email: 'ana@test.com', password: 'Sup3rSecret' })
      expect(JSON.parse(localStorage.getItem('tranqui_user') || 'null')).toEqual(fakeUser)
    })

    it('shows an error alert on invalid credentials and does not call onLoginSuccess', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.login).mockRejectedValueOnce(new Error('Credenciales no válidas.'))
      const { onLoginSuccess } = renderLoginPage()

      await user.type(screen.getByLabelText('Email'), 'ana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'wrongpass')
      await user.click(getLoginSubmitButton())

      await waitFor(() => expect(showAlertMock).toHaveBeenCalledWith('Credenciales no válidas.', 'error'))
      expect(onLoginSuccess).not.toHaveBeenCalled()
      expect(localStorage.getItem('tranqui_user')).toBeNull()
    })

    it.each([
      ['Unauthorized', 'El email o la contraseña no son correctos.'],
      ['Tu sesión se cerró porque entraste desde otro lugar.', 'Tu sesión se cerró porque entraste desde otro lugar.'],
    ])('con el error "%s" muestra "%s"', async (delServidor, mostrado) => {
      const user = userEvent.setup()
      vi.mocked(api.login).mockRejectedValueOnce(new Error(delServidor))
      renderLoginPage()

      await user.type(screen.getByLabelText('Email'), 'ana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'wrongpass')
      await user.click(getLoginSubmitButton())

      await waitFor(() => expect(showAlertMock).toHaveBeenCalledWith(mostrado, 'error'))
    })

    it('redirects to the verify-email tab when login fails because the account is unverified', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.login).mockRejectedValueOnce(new Error('Debés verificar tu correo antes de ingresar.'))
      renderLoginPage()

      await user.type(screen.getByLabelText('Email'), 'ana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'somepass')
      await user.click(getLoginSubmitButton())

      await waitFor(() => expect(screen.getByLabelText('Código de Verificación')).toBeInTheDocument())
    })

    it('blocks submission with a warning alert when email or password is empty', async () => {
      const user = userEvent.setup()
      renderLoginPage()

      // Fill only the email so the native `required` attribute on the empty password
      // field doesn't itself block the submit event before handleFormLogin runs.
      await user.type(screen.getByLabelText('Email'), 'ana@test.com')
      const form = getLoginSubmitButton().closest('form')!
      // Remove native validation so we hit the JS-level guard in handleFormLogin.
      form.querySelectorAll('[required]').forEach((el) => el.removeAttribute('required'))
      await user.click(getLoginSubmitButton())

      expect(showAlertMock).toHaveBeenCalledWith('Por favor, completá todos los campos.', 'warning')
      expect(api.login).not.toHaveBeenCalled()
    })
  })

  describe('Tab toggle', () => {
    it('switches between the Login and Register forms', async () => {
      const user = userEvent.setup()
      renderLoginPage()

      expect(screen.getByLabelText('Email')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Registrarse' }))
      expect(screen.getByText('Creá tu cuenta en un minuto')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Iniciar Sesión' }))
      expect(screen.getByLabelText('Email')).toBeInTheDocument()
    })

    it('opens straight on the register form when the URL has ?registro (landing "Crear cuenta")', () => {
      window.history.pushState({}, '', '/login?registro')
      try {
        renderLoginPage()
        expect(screen.getByText('Creá tu cuenta en un minuto')).toBeInTheDocument()
      } finally {
        window.history.pushState({}, '', '/')
      }
    })
  })

  describe('Register tab — registro simple', () => {
    async function fillRegister(
      user: ReturnType<typeof userEvent.setup>,
      { password = 'Sup3rSecret1', terms = true }: { password?: string; terms?: boolean } = {}
    ) {
      await user.click(screen.getByRole('button', { name: 'Registrarse' }))
      await user.click(screen.getByRole('button', { name: /Soy paciente/ }))
      await user.type(screen.getByLabelText('Nombre'), 'Juana')
      await user.type(screen.getByLabelText('Apellido'), 'Pérez')
      await user.type(screen.getByPlaceholderText('ejemplo@correo.com'), 'juana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), password)
      if (terms) await user.click(screen.getByLabelText(/Acepto los/))
    }

    it('asks only for nombre, apellido, email and contraseña: no DNI, nacimiento, teléfono or obra social', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await user.click(screen.getByRole('button', { name: 'Registrarse' }))
      await user.click(screen.getByRole('button', { name: /Soy paciente/ }))

      expect(screen.queryByPlaceholderText('DD/MM/AAAA')).not.toBeInTheDocument()
      expect(screen.queryByPlaceholderText('12345678')).not.toBeInTheDocument()
      expect(screen.queryByPlaceholderText('1112345678')).not.toBeInTheDocument()
      expect(screen.queryByText(/Tengo Cobertura/)).not.toBeInTheDocument()
    })

    it('says exactly that the terms are missing instead of disabling the button', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await fillRegister(user, { terms: false })
      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Términos: Tenés que aceptar los términos de servicio y la política de privacidad.')
      expect(screen.getByLabelText(/Acepto los/)).toHaveFocus()
      expect(api.register).not.toHaveBeenCalled()
    })

    it('lists every missing field at once, marks each one and focuses the first', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await user.click(screen.getByRole('button', { name: 'Registrarse' }))
      await user.click(screen.getByRole('button', { name: /Soy paciente/ }))
      await user.type(screen.getByLabelText('Nombre'), 'Juana')
      await user.type(screen.getByPlaceholderText('ejemplo@correo.com'), 'juana@')
      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

      const resumen = screen.getByRole('alert')
      expect(resumen).toHaveTextContent('Apellido: Falta tu apellido.')
      expect(resumen).toHaveTextContent('Email: El email no es válido')
      expect(resumen).toHaveTextContent('Contraseña: Falta la contraseña.')
      expect(resumen).not.toHaveTextContent('Nombre:')
      expect(screen.getByLabelText('Apellido')).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByLabelText('Apellido')).toHaveFocus()
      expect(screen.getByLabelText('Nombre')).not.toHaveAttribute('aria-invalid')

      await user.type(screen.getByLabelText('Apellido'), 'P')
      expect(screen.getByLabelText('Apellido')).not.toHaveAttribute('aria-invalid')
    })

    it('blocks a weak password without calling the API', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await fillRegister(user, { password: 'abcdefgh' })
      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

      expect(screen.getByRole('alert')).toHaveTextContent('A la contraseña le falta una mayúscula y un número.')
      expect(api.register).not.toHaveBeenCalled()
    })

    it('lets the person see the password they typed', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await fillRegister(user)
      const input = screen.getByLabelText('Contraseña')
      expect(input).toHaveAttribute('type', 'password')
      await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
      expect(input).toHaveAttribute('type', 'text')
    })

    it('registers a PACIENTE with the minimal payload and moves to the verify-email tab', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.register).mockResolvedValueOnce({})
      renderLoginPage()
      await fillRegister(user)
      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

      await waitFor(() => expect(api.register).toHaveBeenCalledTimes(1))
      expect(vi.mocked(api.register).mock.calls[0][0]).toEqual({
        email: 'juana@test.com',
        password: 'Sup3rSecret1',
        rol: 'PACIENTE',
        nombre: 'Juana',
        apellido: 'Pérez',
        aceptaTerminos: true,
      })
      expect(showAlertMock).toHaveBeenCalledWith(
        '¡Registro exitoso! Enviamos un código de 6 dígitos a tu correo para activar tu cuenta.',
        'success'
      )
      await waitFor(() => expect(screen.getByLabelText('Código de Verificación')).toBeInTheDocument())
    })

    it('starts by choosing between paciente and profesional', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await user.click(screen.getByRole('button', { name: 'Registrarse' }))
      expect(screen.getByRole('button', { name: /Soy paciente/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Soy profesional/ })).toBeInTheDocument()
      expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument()
    })

    async function registrarProfesional(user: ReturnType<typeof userEvent.setup>, profesion?: RegExp) {
      await user.click(screen.getByRole('button', { name: 'Registrarse' }))
      await user.click(screen.getByRole('button', { name: /Soy profesional/ }))
      if (profesion) await user.click(screen.getByRole('radio', { name: profesion }))
      await user.type(screen.getByLabelText('Nombre'), 'Ana')
      await user.type(screen.getByLabelText('Apellido'), 'Gómez')
      await user.type(screen.getByPlaceholderText('ejemplo@correo.com'), 'ana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'Sup3rSecret1')
      await user.click(screen.getByLabelText(/Acepto los/))
      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    }

    it('registers a psicólogo/a with profession psicologo (plan Consultorio), not as psiquiatra', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.register).mockResolvedValueOnce({})
      renderLoginPage()
      await registrarProfesional(user, /Psicólogo/)

      await waitFor(() => expect(api.register).toHaveBeenCalledTimes(1))
      expect(vi.mocked(api.register).mock.calls[0][0]).toMatchObject({
        rol: 'PSIQUIATRA', profession: 'psicologo', titulo: 'Lic. en Psicología', specialty: 'Psicología Clínica',
        nombre: 'Ana', apellido: 'Gómez',
      })
      expect(Object.keys(vi.mocked(api.register).mock.calls[0][0])).not.toContain('matricula')
    })

    it('registers a psiquiatra with profession psiquiatra', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.register).mockResolvedValueOnce({})
      renderLoginPage()
      await registrarProfesional(user, /^Psiquiatra/)

      await waitFor(() => expect(api.register).toHaveBeenCalledTimes(1))
      expect(vi.mocked(api.register).mock.calls[0][0]).toMatchObject({
        rol: 'PSIQUIATRA', profession: 'psiquiatra', titulo: 'Médico/a Psiquiatra', specialty: 'Psiquiatría',
      })
    })

    it('asks the profesional to choose psicólogo/a or psiquiatra before creating the account', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await registrarProfesional(user)

      expect(screen.getByRole('alert')).toHaveTextContent('Profesión: Elegí si sos psicólogo/a o psiquiatra.')
      expect(api.register).not.toHaveBeenCalled()
    })

    it('"Cambiar" goes back to the choice without losing what was typed', async () => {
      const user = userEvent.setup()
      renderLoginPage()
      await user.click(screen.getByRole('button', { name: 'Registrarse' }))
      await user.click(screen.getByRole('button', { name: /Soy paciente/ }))
      await user.type(screen.getByLabelText('Nombre'), 'Juana')
      await user.click(screen.getByRole('button', { name: 'Cambiar' }))
      await user.click(screen.getByRole('button', { name: /Soy profesional/ }))

      expect(screen.getByLabelText('Nombre')).toHaveValue('Juana')
      expect(screen.getByText('Cuenta de profesional')).toBeInTheDocument()
    })

    it.each([
      ['/login?registro&profesional', 'Cuenta de profesional'],
      ['/login?registro&paciente', 'Cuenta de paciente'],
    ])('the direct link %s skips the choice', (url, texto) => {
      window.history.pushState({}, '', url)
      try {
        renderLoginPage()
        expect(screen.getByText(texto)).toBeInTheDocument()
      } finally {
        window.history.pushState({}, '', '/')
      }
    })
  })

  describe('Forgot / reset password', () => {
    it('requests a recovery code and moves to the reset-password tab', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.forgotPassword).mockResolvedValueOnce({})
      renderLoginPage()

      await user.click(screen.getByText('¿Olvidaste tu contraseña?'))
      await user.type(screen.getByLabelText('Email Registrado'), 'ana@test.com')
      await user.click(screen.getByRole('button', { name: 'Enviar Código de Recuperación' }))

      await waitFor(() => expect(api.forgotPassword).toHaveBeenCalledWith({ email: 'ana@test.com' }))
      expect(showAlertMock).toHaveBeenCalledWith(
        'Si el correo está registrado, recibirás un código de 6 dígitos.',
        'success'
      )
      await waitFor(() => expect(screen.getByLabelText('Código de 6 dígitos')).toBeInTheDocument())
    })

    it('rejects a weak new password on the reset-password tab without calling the API', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.forgotPassword).mockResolvedValueOnce({})
      renderLoginPage()

      await user.click(screen.getByText('¿Olvidaste tu contraseña?'))
      await user.type(screen.getByLabelText('Email Registrado'), 'ana@test.com')
      await user.click(screen.getByRole('button', { name: 'Enviar Código de Recuperación' }))
      await screen.findByLabelText('Código de 6 dígitos')

      await user.type(screen.getByLabelText('Código de 6 dígitos'), '123456')
      const [newPasswordInput, confirmNewPasswordInput] = screen.getAllByPlaceholderText('********')
      await user.type(newPasswordInput, 'weak')
      await user.type(confirmNewPasswordInput, 'weak')
      await user.click(screen.getByRole('button', { name: 'Restablecer Contraseña' }))

      expect(showAlertMock).toHaveBeenCalledWith(
        'La contraseña debe tener al menos 8 caracteres.',
        'warning'
      )
      expect(api.resetPassword).not.toHaveBeenCalled()
    })

    it('resets the password successfully and returns to the login tab', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.forgotPassword).mockResolvedValueOnce({})
      ;vi.mocked(api.resetPassword).mockResolvedValueOnce({})
      renderLoginPage()

      await user.click(screen.getByText('¿Olvidaste tu contraseña?'))
      await user.type(screen.getByLabelText('Email Registrado'), 'ana@test.com')
      await user.click(screen.getByRole('button', { name: 'Enviar Código de Recuperación' }))
      await screen.findByLabelText('Código de 6 dígitos')

      await user.type(screen.getByLabelText('Código de 6 dígitos'), '654321')
      const [newPasswordInput, confirmNewPasswordInput] = screen.getAllByPlaceholderText('********')
      await user.type(newPasswordInput, 'Sup3rSecret1')
      await user.type(confirmNewPasswordInput, 'Sup3rSecret1')
      await user.click(screen.getByRole('button', { name: 'Restablecer Contraseña' }))

      await waitFor(() =>
        expect(api.resetPassword).toHaveBeenCalledWith({
          email: 'ana@test.com',
          codigo: '654321',
          newPassword: 'Sup3rSecret1',
        })
      )
      expect(showAlertMock).toHaveBeenCalledWith(
        '¡Tu contraseña fue actualizada con éxito! Ya podés iniciar sesión.',
        'success'
      )
      await waitFor(() => expect(screen.getByLabelText('Email')).toBeInTheDocument())
    })
  })

  describe('Verify email', () => {
    it('shows a warning and does not call the API when the code is not 6 digits', async () => {
      const user = userEvent.setup()
      renderLoginPage()

      // Trigger the verify tab through a failed login that requires verification.
      ;vi.mocked(api.login).mockRejectedValueOnce(new Error('Debés verificar tu correo antes de ingresar.'))
      await user.type(screen.getByLabelText('Email'), 'ana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'somepass')
      await user.click(getLoginSubmitButton())
      await screen.findByLabelText('Código de Verificación')

      await user.type(screen.getByLabelText('Código de Verificación'), '123')
      await user.click(screen.getByRole('button', { name: 'Verificar y Activar Cuenta' }))

      expect(showAlertMock).toHaveBeenCalledWith(
        'Ingresá el código de 6 dígitos recibido por correo.',
        'warning'
      )
      expect(api.verifyEmail).not.toHaveBeenCalled()
    })

    it('verifies successfully and returns to the login tab with prefilled credentials', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.login).mockRejectedValueOnce(new Error('Debés verificar tu correo antes de ingresar.'))
      ;vi.mocked(api.verifyEmail).mockResolvedValueOnce({})
      renderLoginPage()

      await user.type(screen.getByLabelText('Email'), 'ana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'somepass')
      await user.click(getLoginSubmitButton())
      await screen.findByLabelText('Código de Verificación')

      await user.type(screen.getByLabelText('Código de Verificación'), '654321')
      await user.click(screen.getByRole('button', { name: 'Verificar y Activar Cuenta' }))

      await waitFor(() =>
        expect(api.verifyEmail).toHaveBeenCalledWith({ email: 'ana@test.com', codigo: '654321' })
      )
      expect(showAlertMock).toHaveBeenCalledWith(
        '¡Email verificado con éxito! Ya podés iniciar sesión.',
        'success'
      )
      await waitFor(() => expect(screen.getByLabelText('Email')).toBeInTheDocument())
    })

    it('resends the verification code', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.login).mockRejectedValueOnce(new Error('Debés verificar tu correo antes de ingresar.'))
      ;vi.mocked(api.resendCode).mockResolvedValueOnce({})
      renderLoginPage()

      await user.type(screen.getByLabelText('Email'), 'ana@test.com')
      await user.type(screen.getByLabelText('Contraseña'), 'somepass')
      await user.click(getLoginSubmitButton())
      await screen.findByLabelText('Código de Verificación')

      await user.click(screen.getByRole('button', { name: 'Reenviar código' }))

      await waitFor(() => expect(api.resendCode).toHaveBeenCalledWith({ email: 'ana@test.com' }))
      expect(showAlertMock).toHaveBeenCalledWith('Se envió un nuevo código de verificación a tu correo.', 'success')
    })
  })
})
