// Inspiration chips for the owner's optional request, grouped per mode.
// None of them asks to change or add food: the backend would ignore that part.

export const REQUEST_LIMIT = 300

export const REQUEST_IDEAS = {
  enhancer: [
    {
      id: 'cleanup',
      label: 'Nettoyage',
      ideas: [
        'Retirez les tasses et les serviettes autour de l’assiette',
        'Enlevez les miettes et les taches sur la table',
        'Retirez le téléphone et les objets en bord de photo',
      ],
    },
    {
      id: 'light',
      label: 'Lumière',
      ideas: [
        'Lumière plus chaude, comme en fin de journée',
        'Lumière naturelle plus claire',
        'Ombres plus douces',
      ],
    },
    {
      id: 'frame',
      label: 'Cadre',
      ideas: ['Arrière-plan légèrement flou', 'Couleurs plus vives mais naturelles', 'Rendu plus net et détaillé'],
    },
  ],
  custom: [
    {
      id: 'mood',
      label: 'Ambiance',
      ideas: [
        'Ambiance de Noël, tons rouge et or',
        'Style minimaliste, fond pastel',
        'Ambiance méditerranéenne, bleu et blanc',
      ],
    },
    {
      id: 'light',
      label: 'Lumière',
      ideas: ['Lumière douce du matin', 'Éclairage chaleureux de soirée', 'Lumière vive et estivale'],
    },
    {
      id: 'props',
      label: 'Accessoires',
      ideas: [
        'Nappe à carreaux rouges et couverts en bois',
        'Quelques fleurs fraîches sur la table',
        'Serviette en lin pliée à côté de l’assiette',
      ],
    },
  ],
  premium: [
    {
      id: 'mood',
      label: 'Ambiance',
      ideas: ['Ambiance noir et or, très chic', 'Style couverture de magazine gastronomique', 'Élégance épurée, tons ivoire'],
    },
    {
      id: 'light',
      label: 'Lumière',
      ideas: ['Lumière dorée de coucher de soleil', 'Éclairage tamisé aux bougies', 'Spot unique, fond sombre'],
    },
    {
      id: 'props',
      label: 'Accessoires',
      ideas: [
        'Ajoutez des bougies et un verre de vin rouge',
        'Verres en cristal et nappe en lin blanc',
        'Couverts dorés et petit vase de fleurs',
      ],
    },
  ],
}

/** Append an idea to the request, separated by a comma. */
export function addIdea(text, idea) {
  const base = text.trim().replace(/[\s,;.]+$/, '')
  return base ? `${base}, ${idea}` : idea
}

/** Remove an idea from the request and tidy the separators left behind. */
export function removeIdea(text, idea) {
  return text
    .replace(idea, '')
    .replace(/\s*,\s*(,\s*)+/g, ', ')
    .replace(/^[\s,;]+|[\s,;]+$/g, '')
}
