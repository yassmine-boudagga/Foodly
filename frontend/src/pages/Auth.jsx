import { Link } from 'react-router-dom'
import { FoodlyMark } from '../components/Brand'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'

export default function Auth({
  mode,
  form,
  error,
  loading,
  onModeChange,
  onChange,
  onSubmit,
}) {
  const isSignup = mode === 'signup'

  return (
    <main className="auth-screen grid min-h-svh lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-navy p-10 text-white lg:flex">
        <Link to="/" className="flex items-center gap-3">
          <FoodlyMark />
          <span>
            <span className="block text-lg font-extrabold">Foodly</span>
            <span className="block text-xs text-white/60">Good food. Great content.</span>
          </span>
        </Link>
        <div className="max-w-md">
          <p className="text-sm font-semibold text-white/70">Foodly pour les restaurateurs</p>
          <h1 className="m-0 mt-3 text-4xl font-extrabold tracking-tight">Donnez à chaque plat l’attention qu’il mérite.</h1>
          <p className="mt-4 text-white/70">
            Créez des visuels professionnels et partagez vos offres, sans passer des heures sur le design.
          </p>
        </div>
        <p className="text-sm text-white/50">Good food. Great content.</p>
      </aside>

      <section className="flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-md p-6 sm:p-8">
          <Link to="/" className="mb-6 flex items-center gap-2 text-sm font-semibold text-muted lg:hidden">
            <FoodlyMark className="size-8" />
            Foodly
          </Link>
          <p className="text-sm font-semibold text-accent">Espace restaurant</p>
          <h2 className="m-0 mt-2 text-2xl font-extrabold tracking-tight">
            {isSignup ? 'Créez votre compte' : 'Bon retour parmi nous'}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {isSignup
              ? 'Commencez à préparer le contenu de votre restaurant.'
              : 'Connectez-vous pour retrouver votre espace Foodly.'}
          </p>

          <div className="mt-6 grid grid-cols-2 rounded-xl bg-canvas p-1" role="tablist" aria-label="Authentification">
            <button
              type="button"
              className={`h-10 rounded-lg text-sm font-semibold ${!isSignup ? 'bg-white text-ink shadow-sm' : 'text-muted'}`}
              onClick={() => onModeChange('login')}
            >
              Se connecter
            </button>
            <button
              type="button"
              className={`h-10 rounded-lg text-sm font-semibold ${isSignup ? 'bg-white text-ink shadow-sm' : 'text-muted'}`}
              onClick={() => onModeChange('signup')}
            >
              Créer un compte
            </button>
          </div>

          <form className="mt-6 grid gap-4" onSubmit={onSubmit}>
            {isSignup && (
              <Input
                label="Nom complet"
                name="full_name"
                value={form.full_name}
                onChange={onChange}
                maxLength={120}
                autoComplete="name"
                placeholder="Jean Dupont"
              />
            )}
            <Input
              label="Adresse e-mail"
              type="email"
              name="email"
              value={form.email}
              onChange={onChange}
              required
              autoComplete="email"
              placeholder="vous@restaurant.fr"
            />
            <Input
              label="Mot de passe"
              type="password"
              name="password"
              value={form.password}
              onChange={onChange}
              required
              minLength={isSignup ? 8 : 1}
              maxLength={128}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              placeholder={isSignup ? '8 caractères minimum' : 'Votre mot de passe'}
            />
            {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
            <Button type="submit" loading={loading} className="w-full">
              {isSignup ? 'Créer mon compte' : 'Se connecter'}
            </Button>
          </form>
        </Card>
      </section>
    </main>
  )
}
