import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { SiteSettingsProvider } from './contexts/SiteSettingsContext';
import { AudioPlayerProvider } from './contexts/AudioPlayerContext';
import { ToastProvider } from './contexts/ToastContext';
import { AiStatusProvider } from './contexts/AiStatusContext';
import { MainLayout } from './components/layout/MainLayout';
import { GlobalAudioDock } from './components/layout/GlobalAudioDock';
import { HomePage } from './pages/HomePage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ArticlePage } from './pages/ArticlePage';
import { CategoryPage } from './pages/CategoryPage';
import { PoetryPage } from './pages/PoetryPage';
import { IraqiPoetryPage } from './pages/IraqiPoetryPage';
import { SubmitPoemPage } from './pages/SubmitPoemPage';
import { AuthorsPage } from './pages/AuthorsPage';
import { AuthorProfilePage } from './pages/AuthorProfilePage';
import { PodcastsPage } from './pages/PodcastsPage';
import { PodcastEpisodeDetailPage } from './pages/PodcastEpisodeDetailPage';
import { AudioWorksPage } from './pages/AudioWorksPage';
import { AudioWorkDetailPage } from './pages/AudioWorkDetailPage';
import { VideosPage } from './pages/VideosPage';
import { VideoDetailPage } from './pages/VideoDetailPage';
import { SearchPage } from './pages/SearchPage';
import { AuthPage } from './pages/AuthPage';
import { ProfilePage } from './pages/ProfilePage';
import { LibraryPage } from './pages/LibraryPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { JoinWritersPage } from './pages/JoinWritersPage';
import { ContactPage } from './pages/ContactPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { FounderPage } from './pages/FounderPage';
import { NotFoundPage, StaticPage } from './pages/StaticPages';

const AskAlmasahaPage = React.lazy(() => import('./pages/AskAlmasahaPage'));

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <SiteSettingsProvider>
            <AudioPlayerProvider>
              <AiStatusProvider>
                <BrowserRouter>
                <MainLayout>
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/categories" element={<CategoriesPage />} />
                    <Route path="/article/:slug" element={<ArticlePage />} />
                    <Route path="/category/:slug" element={<CategoryPage />} />
                    <Route path="/poetry" element={<PoetryPage />} />
                    <Route path="/iraqi-poetry" element={<IraqiPoetryPage />} />
                    <Route path="/submit-poem" element={<SubmitPoemPage />} />
                    <Route path="/authors" element={<AuthorsPage />} />
                    <Route path="/author/:slug" element={<AuthorProfilePage />} />
                    <Route path="/podcasts" element={<PodcastsPage />} />
                    <Route path="/podcast/:slug" element={<PodcastEpisodeDetailPage />} />
                    <Route path="/audio" element={<AudioWorksPage />} />
                    <Route path="/audio/:slug" element={<AudioWorkDetailPage />} />
                    <Route path="/videos" element={<VideosPage />} />
                    <Route path="/video/:slug" element={<VideoDetailPage />} />
                    <Route path="/search" element={<SearchPage />} />
                    <Route
                      path="/ask"
                      element={
                        <React.Suspense
                          fallback={
                            <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-ink-muted">
                              جارٍ تحميل اسأل المساحة...
                            </div>
                          }
                        >
                          <AskAlmasahaPage />
                        </React.Suspense>
                      }
                    />
                    <Route path="/auth" element={<AuthPage />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/library" element={<LibraryPage />} />
                    <Route path="/notifications" element={<NotificationsPage />} />
                    <Route path="/join" element={<JoinWritersPage />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/admin" element={<AdminDashboard />} />
                    <Route path="/about" element={<StaticPage page="about" />} />
                    <Route path="/founder" element={<FounderPage />} />
                    <Route path="/editorial-board" element={<StaticPage page="editorial-board" />} />
                    <Route path="/privacy" element={<StaticPage page="privacy" />} />
                    <Route path="/terms" element={<StaticPage page="terms" />} />
                    <Route path="/editorial-policy" element={<StaticPage page="editorial-policy" />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </MainLayout>
                <GlobalAudioDock />
                </BrowserRouter>
              </AiStatusProvider>
            </AudioPlayerProvider>
          </SiteSettingsProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
