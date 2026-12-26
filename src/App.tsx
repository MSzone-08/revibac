import { useEffect, useState } from 'react';
import { DashboardView } from './components/DashboardView';
import { Footer } from './components/Footer';
import { GeneratorView } from './components/GeneratorView';
import { LandingView } from './components/LandingView';
import { LibraryView } from './components/LibraryView';
import { Navbar } from './components/Navbar';
import { PlannerView } from './components/PlannerView';
import { StudyView } from './components/StudyView';
import {
  loadPlanConfig,
  loadSheets,
  savePlanConfig,
  saveSheets,
} from './lib/storage';
import type {
  AppView,
  PlanConfig,
  StudySheet,
  StudyTab,
  Subject,
} from './types';

export default function App() {
  const [sheets, setSheets] = useState<StudySheet[]>(() => loadSheets());
  const [planConfig, setPlanConfig] = useState<PlanConfig | null>(() =>
    loadPlanConfig(),
  );
  const [currentView, setCurrentView] = useState<AppView>('landing');
  const [generatorSubject, setGeneratorSubject] = useState<Subject | undefined>(
    undefined,
  );
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [activeStudyTab, setActiveStudyTab] = useState<StudyTab>('fiche');

  useEffect(() => {
    saveSheets(sheets);
  }, [sheets]);

  useEffect(() => {
    savePlanConfig(planConfig);
  }, [planConfig]);

  const navigate = (view: AppView) => {
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartWithSubject = (subject?: Subject) => {
    setGeneratorSubject(subject);
    navigate('generator');
  };

  const handleSheetCreated = (newSheet: StudySheet) => {
    setSheets((prev) => [newSheet, ...prev]);
    setActiveSheetId(newSheet.id);
    setActiveStudyTab('fiche');
    navigate('study');
  };

  const handleOpenSheet = (sheetId: string, tab: StudyTab = 'fiche') => {
    setActiveSheetId(sheetId);
    setActiveStudyTab(tab);
    navigate('study');
  };

  const handleUpdateSheet = (updated: StudySheet) => {
    setSheets((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s)),
    );
  };

  const handleDeleteSheet = (sheetId: string) => {
    setSheets((prev) => prev.filter((s) => s.id !== sheetId));
    if (activeSheetId === sheetId) {
      setActiveSheetId(null);
      navigate('library');
    }
  };

  const activeSheet = activeSheetId
    ? sheets.find((s) => s.id === activeSheetId) ?? null
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#111827]">
      <Navbar
        currentView={currentView}
        onNavigate={navigate}
        hasSheets={sheets.length > 0}
      />

      <main className="flex-1">
        {currentView === 'landing' && (
          <LandingView
            onStartWithSubject={handleStartWithSubject}
            onNavigate={navigate}
            sheetCount={sheets.length}
          />
        )}

        {currentView === 'generator' && (
          <GeneratorView
            initialSubject={generatorSubject}
            onSheetCreated={handleSheetCreated}
          />
        )}

        {currentView === 'library' && (
          <LibraryView
            sheets={sheets}
            onOpenSheet={handleOpenSheet}
            onCreateNew={handleStartWithSubject}
            onDeleteSheet={handleDeleteSheet}
          />
        )}

        {currentView === 'study' && activeSheet && (
          <StudyView
            key={`${activeSheet.id}-${activeStudyTab}`}
            sheet={activeSheet}
            initialTab={activeStudyTab}
            onBack={() => navigate('library')}
            onUpdateSheet={handleUpdateSheet}
            onDeleteSheet={handleDeleteSheet}
          />
        )}

        {currentView === 'study' && !activeSheet && (
          <LibraryView
            sheets={sheets}
            onOpenSheet={handleOpenSheet}
            onCreateNew={handleStartWithSubject}
            onDeleteSheet={handleDeleteSheet}
          />
        )}

        {currentView === 'planner' && (
          <PlannerView
            sheets={sheets}
            planConfig={planConfig}
            onSavePlanConfig={setPlanConfig}
            onOpenSheet={handleOpenSheet}
            onCreateForSubject={handleStartWithSubject}
          />
        )}

        {currentView === 'dashboard' && (
          <DashboardView
            sheets={sheets}
            planConfig={planConfig}
            onNavigate={navigate}
            onOpenSheet={handleOpenSheet}
            onCreateNew={handleStartWithSubject}
          />
        )}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
