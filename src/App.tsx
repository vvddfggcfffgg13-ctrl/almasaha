import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { AudioPlayerProvider } from './contexts/AudioPlayerContext';
import { ToastProvider } from './contexts/ToastContext';
import { MainLayout } from './components/layout/MainLayout';
import { HomePage } from './pages/HomePage';
import { ArticlePage } from './pages/ArticlePage';
import { CategoryPage } from './pages/CategoryPage';
import { PoetryPage } from './pages/PoetryPage';
import { AuthorsPage } from './pages/AuthorsPage';
import { AuthorProfilePage } from './pages/AuthorProfilePage';
import { PodcastsPage } from './pages/PodcastsPage';
import { VideosPage } from './pages/VideosPage';
import { VideoDetailPage } from './pages/VideoDetailPage';
import { SearchPage } from './pages/SearchPage';
import { AuthPage } from './pages/AuthPage';
import { ProfilePage } from './pages/ProfilePage';
import { LibraryPage } from './pages/LibraryPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { JoinWritersPage } from './pages/JoinWritersPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { NotFoundPage, StaticPage } from './pages/StaticPages';

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <AudioPlayerProvider>
            <BrowserRouter>
              <MainLayout>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/article/:slug" element={<ArticlePage />} />
                  <Route path="/category/:slug" element={<CategoryPage />} />
                  <Route path="/poetry" element={<PoetryPage />} />
                  <Route path="/authors" element={<AuthorsPage />} />
                  <Route path="/author/:slug" element={<AuthorProfilePage />} />
                  <Route path="/podcasts" element={<PodcastsPage />} />
                  <Route path="/videos" element={<VideosPage />} />
                  <Route path="/video/:slug" element={<VideoDetailPage />} />
                  <Route path="/search" element={<SearchPage />} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/library" element={<LibraryPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/join" element={<JoinWritersPage />} />
                  <Route path="/admin" element={<AdminDashboard />} />
                  <Route path="/about" element={<StaticPage page="about" />} />
                  <Route path="/editorial-board" element={<StaticPage page="editorial-board" />} />
                  <Route path="/contact" element={<StaticPage page="contact" />} />
                  <Route path="/privacy" element={<StaticPage page="privacy" />} />
                  <Route path="/terms" element={<StaticPage page="terms" />} />
                  <Route path="/editorial-policy" element={<StaticPage page="editorial-policy" />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </MainLayout>
            </BrowserRouter>
          </AudioPlayerProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
