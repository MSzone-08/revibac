import type { GradeLevel, Subject } from '../types';

export interface CourseSample {
  id: string;
  label: string;
  title: string;
  subject: Subject;
  grade: GradeLevel;
  text: string;
}

export const COURSE_SAMPLES: CourseSample[] = [
  {
    id: 'guerre-froide',
    label: 'Histoire · Guerre froide',
    title: 'Les débuts de la Guerre froide (1947-1953)',
    subject: 'Histoire-Géographie',
    grade: 'Terminale',
    text: `Au lendemain de la Seconde Guerre mondiale, la grande alliance entre les États-Unis et l'URSS se brise rapidement. En 1947, le président américain Harry Truman formule la doctrine du containment (ou endiguement), qui vise à empêcher toute expansion du communisme dans le monde. La même année, le plan Marshall propose une aide économique massive pour reconstruire l'Europe de l'Ouest et y limiter l'influence soviétique. En réaction, Staline crée le Kominform et dénonce l'impérialisme américain : c'est la doctrine Jdanov, qui divise le monde en deux camps irréconciliables.

La crise de Berlin (1948-1949) incarne la première grande confrontation de la Guerre froide. L'URSS bloque les accès terrestres vers Berlin-Ouest, enclave alliée située en zone soviétique. Les États-Unis ripostent par un pont aérien massif pendant près d'un an pour ravitailler la population. En 1949, cette crise aboutit à la partition durable de l'Allemagne en deux États : la République fédérale d'Allemagne (RFA) à l'ouest et la République démocratique allemande (RDA) à l'est.

La Guerre froide désigne ainsi une période d'affrontement idéologique, politique et militaire indirect entre deux superpuissances, sans conflit armé direct sur leurs territoires respectifs. Cette bipolarisation du monde se structure autour d'alliances militaires rivales : l'OTAN est créée en avril 1949 autour des États-Unis, tandis que le bloc soviétique formalise son alliance avec le pacte de Varsovie en 1955. En Asie, la guerre de Corée (1950-1953) illustre ces conflits périphériques qui opposent les deux blocs par États interposés.`,
  },
  {
    id: 'svt-photosynthese',
    label: 'SVT · Photosynthèse',
    title: 'La photosynthèse et la production de matière organique',
    subject: 'SVT',
    grade: 'Première',
    text: `La photosynthèse est le processus métabolique par lequel les végétaux chlorophylliens produisent leur propre matière organique à partir d'eau, de dioxyde de carbone (CO2) et d'énergie lumineuse. Elle se déroule dans des organites cellulaires spécialisés appelés chloroplastes, riches en un pigment vert : la chlorophylle.

Son équation bilan simplifiée s'écrit : 6 CO2 + 6 H2O + énergie lumineuse → C6H12O6 + 6 O2. Le glucose formé (C6H12O6) sert à la croissance de la plante ou est stocké sous forme d'amidon dans les feuilles et les organes de réserve. L'oxygène (O2) est rejeté dans l'atmosphère comme sous-produit.

On distingue deux grandes phases complémentaires. La phase photochimique (dépendante de la lumière) a lieu dans les thylakoïdes des chloroplastes : la chlorophylle capte les photons, permet la photolyse de l'eau et produit de l'énergie chimique sous forme d'ATP ainsi que du dioxygène. La phase chimique (cycle de Calvin) se déroule dans le stroma des chloroplastes : elle utilise l'ATP produit précédemment pour fixer et réduire le dioxyde de carbone en glucides. L'intensité de la photosynthèse dépend de facteurs limitants tels que la luminosité, la température et la concentration en CO2.`,
  },
  {
    id: 'philo-conscience',
    label: 'Philo · La conscience',
    title: 'La conscience et la connaissance de soi',
    subject: 'Philosophie',
    grade: 'Terminale',
    text: `Étymologiquement, le mot « conscience » vient du latin cum scientia, qui signifie « avec savoir ». Être conscient, c'est non seulement percevoir le monde qui nous entoure (conscience immédiate), mais aussi savoir que l'on perçoit et pouvoir revenir par la pensée sur ses propres actes et pensées (conscience réflexive).

Pour René Descartes, dans le Discours de la méthode (1637), la conscience constitue le premier socle de certitude face au doute méthodique. Même si nos sens peuvent nous tromper et si nos raisonnements peuvent contenir des erreurs, le fait même de douter prouve que l'on pense : « Je pense, donc je suis » (cogito ergo sum). La conscience fonde ainsi l'identité du sujet pensant.

Toutefois, la conscience permet-elle une connaissance transparente de soi ? Sigmund Freud remet radicalement en cause cette maîtrise du sujet en introduisant l'hypothèse de l'inconscient psychique. Selon la psychanalyse, une part essentielle de nos désirs et de nos motivations échappe à la conscience parce qu'elle est refoulée. Ainsi, l'homme n'est pas « maître dans sa propre maison » : la conscience ne révèle qu'une partie limitée de notre vie psychique.`,
  },
];
