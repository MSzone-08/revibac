import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import { SUBJECTS, type AppView, type Subject } from '../types';

interface LandingViewProps {
  onStartWithSubject: (subject?: Subject) => void;
  onNavigate: (view: AppView) => void;
  sheetCount: number;
}

const HERO_IMAGE = '/src/assets/images/hero_lycee_study_1798294291678.jpg';
const FLASHCARDS_IMAGE = '/src/assets/images/desk_flashcards_editorial_1798294290057.jpg';

const STEPS = [
  {
    number: '01.',
    title: 'Colle ton cours en quelques secondes',
    description:
      'Copie tes notes, un chapitre du cahier ou un polycopié. Choisis ta matière et ta classe (Seconde, Première ou Terminale).',
  },
  {
    number: '02.',
    title: 'Obtiens fiche, flashcards et quiz',
    description:
      'TekkiBac structure l’essentiel (titres, définitions, dates, formules) et crée des questions tirées uniquement de ton texte.',
  },
  {
    number: '03.',
    title: 'Mémorise durablement jusqu’au bac',
    description:
      'Évalue chaque carte en répétition espacée. Le planning repropose tes cartes difficiles plus souvent avant le jour de l’examen.',
  },
];

const SUBJECT_NOTES: Record<Subject, string> = {
  'Histoire-Géographie': 'Dates, repères, notions et enjeux',
  Français: 'Mouvements, procédés et citations',
  Philosophie: 'Auteurs, concepts et thèses',
  Mathématiques: 'Théorèmes, propriétés et formules',
  'Physique-Chimie': 'Lois, unités et équations',
  SVT: 'Mécanismes, schémas et bilans',
  SES: 'Mécanismes éco et définitions',
  Langues: 'Vocabulaire, idées et grammaire',
};

export function LandingView({
  onStartWithSubject,
  onNavigate,
  sheetCount,
}: LandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [cardsImgFailed, setCardsImgFailed] = useState(false);

  useEffect(() => {
    fetch('/api/events/visit', { method: 'POST' }).catch(() => {
      // Ignore quietly if offline
    });
  }, []);

  return (
    <div className="animate-fade-in">
      {/* Hero Split Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#1D4ED8]">
              Seconde · Première · Terminale · Baccalauréat
            </p>
            <h1 className="mt-4 font-display font-bold text-[#111827] tracking-tight leading-[1.08] text-balance text-[clamp(2.15rem,4vw,3.35rem)]">
              Colle ton cours, obtiens ta fiche, tes flashcards et ton quiz en 30 secondes.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#4B5563] leading-relaxed max-w-xl">
              Fini les heures perdues à recopier tes fiches à la main. Chaque question cite l’extrait exact de ton cours, et tu révises au bon moment jusqu’au jour J.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onStartWithSubject()}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Essayer gratuitement
                <ArrowRight className="w-4 h-4" />
              </button>
              {sheetCount > 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="text-sm font-medium text-[#111827] hover:text-[#1D4ED8] underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sheetCount === 1
                    ? 'Retrouver ma fiche'
                    : `Retrouver mes ${sheetCount} fiches`}
                </button>
              ) : (
                <a
                  href="#methode"
                  className="text-sm font-medium text-[#4B5563] hover:text-[#111827] underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Voir comment ça marche
                </a>
              )}
            </div>

            <p className="mt-6 text-xs text-[#6B7280]">
              Gratuit · Sans publicité · Tes fiches restent sauvegardées dans ton navigateur
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-64 sm:h-80 lg:h-full lg:min-h-[380px] w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#E8ECF2]">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Bureau de révision lumineux d’un lycéen avec cahier ouvert, fiches cartonnées et stylo bleu"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#EFF6FF] to-[#E5E7EB]">
                  <BookOpen className="w-10 h-10 text-[#1D4ED8] mb-3" />
                  <p className="font-display text-lg font-semibold text-[#111827]">
                    Ton espace de révision calme et structuré
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Strip */}
      <section id="methode" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16 border-t border-[#E5E7EB]">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-12">
          {STEPS.map((step) => (
            <div key={step.number}>
              <p className="font-mono text-sm font-medium text-[#1D4ED8] tabular-nums">
                {step.number}
              </p>
              <h2 className="mt-2 font-display text-xl font-semibold text-[#111827] leading-snug">
                {step.title}
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-[#4B5563] leading-relaxed">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Grounded-Source Proof Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-20 border-t border-[#E5E7EB]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#EAEEF3] aspect-[4/3]">
              {!cardsImgFailed ? (
                <img
                  src={FLASHCARDS_IMAGE}
                  alt="Fiches cartonnées de révision disposées avec un stylo bleu sur un bureau clair"
                  referrerPolicy="no-referrer"
                  onError={() => setCardsImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#F1F5F9] to-[#E2E8F0] p-6">
                  <p className="font-display text-base font-semibold text-[#111827]">
                    Répétition espacée et sources vérifiées
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight text-balance">
              Rien d’inventé : chaque réponse s’appuie sur ton cours.
            </h2>
            <p className="mt-4 text-base text-[#4B5563] leading-relaxed max-w-2xl">
              Pour éviter les hors-programme ou les informations erronées, TekkiBac s’interdit d’ajouter des connaissances extérieures. Sous chaque flashcard et chaque correction de quiz, tu retrouves l’extrait exact tiré de ton texte.
            </p>

            {/* Concrete example preview */}
            <div className="mt-8 bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6">
              <div className="text-xs text-[#6B7280] flex items-center gap-2">
                <span>Exemple de question</span>
                <span aria-hidden="true">·</span>
                <span>Histoire-Géographie</span>
                <span aria-hidden="true">·</span>
                <span>Terminale</span>
              </div>
              <p className="mt-2.5 text-base font-semibold text-[#111827]">
                En quelle année l’Allemagne est-elle divisée en deux États (RFA et RDA) ?
              </p>
              <p className="mt-2 text-sm text-[#047857] font-medium">
                Réponse correcte : 1949 — après le blocus de Berlin.
              </p>
              <div className="mt-4 pt-4 border-t border-[#F1F3F6]">
                <p className="text-xs font-medium text-[#6B7280]">
                  Extrait de ton cours
                </p>
                <p className="mt-1 text-sm text-[#374151] italic leading-relaxed">
                  « En 1949, cette crise aboutit à la partition durable de l’Allemagne en deux États : la République fédérale d’Allemagne (RFA) à l’ouest et la République démocratique allemande (RDA) à l’est. »
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Subjects Directory */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16 border-t border-[#E5E7EB]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight">
              Toutes tes matières du lycée
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B5563]">
              Clique sur une matière pour coller ton premier cours dès maintenant.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-l border-[#E5E7EB] bg-white rounded-xl overflow-hidden">
          {SUBJECTS.map((subject) => (
            <button
              key={subject}
              type="button"
              onClick={() => onStartWithSubject(subject)}
              className="group text-left p-5 border-r border-b border-[#E5E7EB] hover:bg-[#EFF6FF]/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-semibold text-[#111827] group-hover:text-[#1D4ED8] transition-colors">
                  {subject}
                </span>
                <ArrowRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#1D4ED8] transition-transform group-hover:translate-x-0.5 shrink-0" />
              </div>
              <p className="mt-1.5 text-sm text-[#6B7280]">
                {SUBJECT_NOTES[subject]}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Quiet Final Call to Action */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-6">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight text-balance">
              Prêt à réviser plus vite et avec moins de stress ?
            </h2>
            <p className="mt-2.5 text-base text-[#4B5563]">
              Lance ta première fiche en collant un simple chapitre. Tu retrouveras ensuite tes cartes et ton planning à chaque visite.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onStartWithSubject()}
            className="inline-flex items-center gap-2 px-6 py-3.5 text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Essayer gratuitement
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
