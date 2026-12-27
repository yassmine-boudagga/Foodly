import { useState } from 'react'
import afterImage from '../assets/home/after.webp'
import beforeImage from '../assets/home/before.webp'
import customIcon from '../assets/modes/custom.webp'
import enhancerIcon from '../assets/modes/enhancer.webp'
import premiumIcon from '../assets/modes/premium.webp'
import { Arrow, Check, Logo, Sparkle, Stars } from '../components/WelcomeUi'
import './Welcome.css'

const CURRENT_YEAR = new Date().getFullYear()

const NAV = [
  ['#avant-apres', 'Avant / Après'],
  ['#etapes', 'Comment ça marche'],
  ['#modes', 'Modes'],
  ['#avis', 'Avis'],
  ['#faq', 'FAQ'],
]

const STATS = [
  ['100+', 'restaurants nous font confiance'],
  ['12 000', 'visuels générés'],
  ['45 s', 'pour créer une publication'],
]

const CHANGES = [
  ['Mise en scène réinventée', 'La terrasse en plein soleil devient un rooftop de nuit, bougies et verres en cristal.'],
  ['Le plat reste le vôtre', 'Mêmes scones, même assiette, même garniture : seul le décor change.'],
  ['Votre nom et votre offre', '« Brothers » et « 20 % de réduction aujourd’hui ! » intégrés avec une typographie soignée.'],
  ['Prêt à publier', 'Format Story 9:16, directement publiable sur Instagram et Facebook.'],
]

const STEPS = [
  ['Choisissez un mode', 'Enhancer, Design personnalisé ou Design Premium.'],
  ['Importez votre photo', 'Une simple photo de smartphone suffit.'],
  ['Ajoutez votre offre', 'Nom, logo, adresse, téléphone, promo et bouton d’action sont ajoutés pour vous.'],
  ['Publiez', 'Facebook, Instagram ou les deux, tout de suite ou programmé.'],
]

const MODES = [
  [enhancerIcon, 'Enhancer', 'Lumière, couleurs, contraste et netteté améliorés. Votre plat reste fidèle à la réalité.', '1 crédit'],
  [customIcon, 'Design personnalisé', 'Choisissez le fond, la table, la vaisselle et la mise en scène, ou donnez vos références.', '2 crédits'],
  [premiumIcon, 'Design Premium', 'Une ambiance luxe, nocturne ou raffinée générée à partir de quelques réglages et d’une description.', '4 crédits'],
]

const FEATURES = [
  ['Profil de restaurant réutilisable', 'Renseignez vos informations une seule fois. Elles sont insérées dans chaque visuel.'],
  ['Messages promotionnels', '« 20 % de réduction aujourd’hui ! », « Menu du jour » : modifiez le texte et le bouton d’action.'],
  ['Story, carré ou horizontal', 'Exportez au format 9:16, 1:1 ou 16:9 selon l’endroit où vous publiez.'],
  ['Publication directe', 'Facebook et Instagram depuis la même page, avec aperçu avant de publier.'],
  ['Multi-restaurants et équipe', 'Gérez plusieurs adresses et invitez vos collaborateurs avec des rôles.'],
  ['Web et mobile', 'Utilisable sur ordinateur comme sur téléphone, là où vous travaillez.'],
]

const TESTIMONIALS = [
  ['Avant, je passais mes dimanches à retoucher des photos. Maintenant, c’est réglé en cinq minutes.', 'Karim B.', 'Le Petit Gourmet, Lyon', 'KB'],
  ['Nos publications promo sont enfin régulières, et nos clients nous le disent en salle.', 'Sophie M.', 'Café des Halles, Lille', 'SM'],
  ['Le rendu est digne d’un photographe, sans en payer un chaque semaine.', 'Yassine T.', 'Burger Atelier, Tunis', 'YT'],
]

const FAQ = [
  ['Ai-je besoin de compétences en photo ou en design ?', 'Non. Vous importez une photo prise au smartphone et Foodly s’occupe du reste.'],
  ['Mon plat sera-t-il modifié ?', 'Avec le mode Enhancer, l’apparence réelle du plat est conservée. Seules la lumière, les couleurs et la netteté sont améliorées. Les modes Design changent le décor autour du plat.'],
  ['Quels formats puis-je obtenir ?', 'Story (9:16), carré (1:1) pour le fil et horizontal (16:9) pour une couverture ou un site. Le mode Enhancer peut aussi garder le cadrage d’origine.'],
  ['Puis-je publier directement sur Instagram et Facebook ?', 'Oui, après avoir connecté vos pages. La programmation dépend des autorisations Meta.'],
  ['Y a-t-il un essai gratuit ?', 'Oui, chaque restaurant démarre avec un plan gratuit et des crédits offerts.'],
]

function Compare() {
  const [view, setView] = useState('after')
  const isAfter = view === 'after'

  return (
    <div className="fw-compare">
      <div className="fw-toggle" role="group" aria-label="Choisir la version affichée">
        <button type="button" aria-pressed={!isAfter} onClick={() => setView('before')}>Avant</button>
        <button type="button" aria-pressed={isAfter} onClick={() => setView('after')}>Après</button>
        <span className={`fw-toggle-thumb ${isAfter ? 'is-after' : ''}`} aria-hidden="true" />
      </div>
      <div className="fw-phone">
        <img className={`fw-phone-img ${isAfter ? '' : 'is-shown'}`} src={beforeImage} alt="Photo d’origine : scones sur une table en terrasse, prise au smartphone" width="720" height="960" loading="lazy" decoding="async" />
        <img className={`fw-phone-img ${isAfter ? 'is-shown' : ''}`} src={afterImage} alt="Visuel Foodly : les mêmes scones sur un rooftop de nuit avec le nom Brothers et l’offre 20 % de réduction aujourd’hui" width="720" height="1280" loading="lazy" decoding="async" />
        <span className="fw-phone-badge">{isAfter ? 'Design Premium · Story 9:16' : 'Photo smartphone'}</span>
      </div>
    </div>
  )
}

export default function Welcome({ onLogin, onSignup }) {
  const [open, setOpen] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="fw">
      <header className="fw-nav">
        <div className="fw-wrap fw-nav-in">
          <Logo />
          <nav className={`fw-nav-links ${menuOpen ? 'is-open' : ''}`} id="fw-menu" aria-label="Navigation principale">
            {NAV.map(([href, label]) => <a key={href} href={href} onClick={() => setMenuOpen(false)}>{label}</a>)}
            <button type="button" className="fw-btn fw-btn-ghost fw-menu-login" onClick={onLogin}>Se connecter</button>
            <button type="button" className="fw-btn fw-btn-primary fw-menu-login" onClick={onSignup}>Essayer gratuitement</button>
          </nav>
          <div className="fw-nav-cta">
            <button type="button" className="fw-link fw-button-reset" onClick={onLogin}>Se connecter</button>
            <button type="button" className="fw-btn fw-btn-primary fw-btn-sm" onClick={onSignup}>Essayer gratuitement</button>
            <button type="button" className="fw-burger" aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={menuOpen} aria-controls="fw-menu" onClick={() => setMenuOpen(!menuOpen)}>
              <span /><span /><span />
            </button>
          </div>
        </div>
      </header>

      <main>
        <section className="fw-hero">
          <div className="fw-wrap fw-hero-grid">
            <div>
              <div className="fw-pill"><Stars /> <b>4,5/5</b> <span>· +100 restaurateurs</span></div>
              <h1>De la photo de votre plat à la publication Instagram, <span className="fw-grad">en un seul endroit.</span></h1>
              <p className="fw-lead">Foodly transforme une photo de smartphone en visuel professionnel, y ajoute automatiquement votre nom, votre adresse et votre offre du jour, puis le publie sur Facebook et Instagram.</p>
              <div className="fw-hero-btns">
                <button type="button" className="fw-btn fw-btn-primary" onClick={onSignup}>Créer mon premier visuel <Arrow /></button>
                <a className="fw-btn fw-btn-ghost" href="#avant-apres">Voir un exemple</a>
              </div>
              <ul className="fw-checks"><li><Check /> Sans carte bancaire</li><li><Check /> Sans compétences en design</li><li><Check /> Prêt en moins d’une minute</li></ul>
            </div>
            <div className="fw-showcase" aria-label="Exemple avant et après">
              <figure className="fw-shot fw-shot-before">
                <img src={beforeImage} alt="Photo d’origine prise au smartphone" width="720" height="960" fetchPriority="high" />
                <figcaption>Avant</figcaption>
              </figure>
              <span className="fw-showcase-link" aria-hidden="true"><Sparkle /></span>
              <figure className="fw-shot fw-shot-after">
                <img src={afterImage} alt="Le même plat transformé en visuel promotionnel par Foodly" width="720" height="1280" fetchPriority="high" />
                <figcaption><Sparkle /> Après, avec Foodly</figcaption>
              </figure>
            </div>
          </div>
          <div className="fw-wrap"><dl className="fw-stats">{STATS.map(([value, label]) => <div key={label}><dt>{value}</dt><dd>{label}</dd></div>)}</dl></div>
        </section>

        <section className="fw-section fw-dark" id="avant-apres">
          <div className="fw-wrap fw-ba-grid">
            <div>
              <div className="fw-head fw-head-light">
                <span className="fw-eyebrow">Exemple réel</span>
                <h2>Une photo prise en terrasse. Un visuel prêt pour la story.</h2>
                <p>Basculez entre les deux versions pour voir ce que Foodly a fait du même plat.</p>
              </div>
              <ul className="fw-changes">
                {CHANGES.map(([title, detail]) => <li key={title}><span className="fw-changes-ic"><Check /></span><div><h3>{title}</h3><p>{detail}</p></div></li>)}
              </ul>
              <button type="button" className="fw-btn fw-btn-gold" onClick={onSignup}>Transformer ma photo <Arrow /></button>
            </div>
            <Compare />
          </div>
        </section>

        <section className="fw-section" id="etapes"><div className="fw-wrap"><div className="fw-head"><span className="fw-eyebrow">Comment ça marche</span><h2>Quatre étapes, un seul outil.</h2></div><ol className="fw-steps">{STEPS.map(([title, detail], i) => <li key={title}><span className="fw-step-n">{i + 1}</span><h3>{title}</h3><p>{detail}</p></li>)}</ol></div></section>

        <section className="fw-section fw-soft" id="modes"><div className="fw-wrap"><div className="fw-head"><span className="fw-eyebrow">Modes de création</span><h2>Trois façons de créer</h2><p>Du simple coup d’éclat à l’ambiance sur mesure.</p></div><div className="fw-modes">{MODES.map(([icon, title, detail, tag], i) => <article className={`fw-mode ${i === 2 ? 'fw-mode-premium' : ''}`} key={title}>{i === 2 && <span className="fw-mode-flag">Utilisé dans l’exemple</span>}<img className="fw-mode-icon" src={icon} alt="" width="64" height="64" loading="lazy" /><div className="fw-mode-top"><h3>{title}</h3><span className="fw-tag">{tag}</span></div><p>{detail}</p></article>)}</div><p className="fw-note">Coûts en crédits indicatifs.</p></div></section>

        <section className="fw-section"><div className="fw-wrap"><div className="fw-head"><span className="fw-eyebrow">Fonctionnalités</span><h2>Tout ce qu’il faut pour communiquer, sans jongler entre cinq outils</h2></div><div className="fw-features">{FEATURES.map(([title, detail]) => <div className="fw-feature" key={title}><span className="fw-feature-ic"><Check /></span><div><h3>{title}</h3><p>{detail}</p></div></div>)}</div></div></section>

        <section className="fw-section fw-soft" id="avis"><div className="fw-wrap"><div className="fw-head"><div className="fw-rating-big"><b>4,5</b><span>/5</span><Stars /></div><h2>Apprécié par plus de 100 restaurateurs</h2></div><div className="fw-testis">{TESTIMONIALS.map(([quote, name, restaurant, initials]) => <figure className="fw-testi" key={name}><Stars rating={5} /><blockquote>{quote}</blockquote><figcaption><span className="fw-avatar">{initials}</span><span><b>{name}</b><br />{restaurant}</span></figcaption></figure>)}</div></div></section>

        <section className="fw-section" id="faq"><div className="fw-wrap fw-narrow"><div className="fw-head"><h2>Questions fréquentes</h2></div>{FAQ.map(([question, answer], i) => <div className={`fw-faq ${open === i ? 'is-open' : ''}`} key={question}><button type="button" aria-expanded={open === i} aria-controls={`fw-faq-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>{question}<span aria-hidden="true">+</span></button><div className="fw-faq-a" id={`fw-faq-${i}`} role="region" hidden={open !== i}><p>{answer}</p></div></div>)}</div></section>

        <section className="fw-final">
          <div className="fw-wrap fw-final-grid">
            <div>
              <h2>Votre prochain plat mérite mieux qu’une photo sombre.</h2>
              <p>Créez votre premier visuel gratuitement et publiez-le dès aujourd’hui.</p>
              <button type="button" className="fw-btn fw-btn-gold" onClick={onSignup}>Commencer gratuitement <Arrow /></button>
              <small className="fw-final-note">Sans carte bancaire · Crédits offerts à l’inscription</small>
            </div>
            <img className="fw-final-img" src={afterImage} alt="" width="720" height="1280" loading="lazy" />
          </div>
        </section>
      </main>

      <footer className="fw-footer"><div className="fw-wrap fw-footer-in"><div><Logo light /><p>Good food. Great content.</p></div><nav aria-label="Pied de page">{NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}<button type="button" className="fw-button-reset" onClick={onLogin}>Se connecter</button></nav><small>© {CURRENT_YEAR} Foodly. Tous droits réservés.</small></div></footer>
    </div>
  )
}
