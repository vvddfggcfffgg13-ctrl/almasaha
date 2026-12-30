import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { SiteSettingsProvider } from './contexts/SiteSettingsContext';
import { SiteControlProvider } from './contexts/SiteControlContext';
import { AudioPlayerProvider } from './contexts/AudioPlayerContext';
import { ToastProvider } from './contexts/ToastContext';
import { AiStatusProvider } from './contexts/AiStatusContext';
import { MainLayout } from './components/layout/MainLayout';
import { SectionGuard } from './components/layout/SectionGuard';
import { GlobalAudioDock } from './components/layout/GlobalAudioDock';
import { HomePage } from './pages/HomePage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ArticlePage } from './pages/ArticlePage';
import { CategoryPage } from './pages/CategoryPage';
import { PoetryPage } from './pages/PoetryPage';
import { IraqiPoetryPage } from './pages/IraqiPoetryPage';
import { PoetsPage } from './pages/PoetsPage';
import { PoetProfilePage } from './pages/PoetProfilePage';
import { FiguresPage } from './pages/FiguresPage';
import { FigureProfilePage } from './pages/FigureProfilePage';
import { WorkDetailPage } from './pages/WorkDetailPage';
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
import { NewsPage } from './pages/NewsPage';
import { NewsDetailPage } from './pages/NewsDetailPage';

const AskAlmasahaPage = React.lazy(() => import('./pages/AskAlmasahaPage'));

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <SiteSettingsProvider>
            <SiteControlProvider>
              <AudioPlayerProvider>
                <AiStatusProvider>
                  <BrowserRouter>
                    <MainLayout>
                      <Routes>
                        <Route path="/" element={<HomePage />} />
                        <Route
                          path="/news"
                          element={
                            <SectionGuard controlId="news" sectionName="أخبار المساحة">
                              <NewsPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/news/:slug"
                          element={
                            <SectionGuard controlId="news" sectionName="أخبار المساحة">
                              <NewsDetailPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/categories"
                          element={
                            <SectionGuard controlId="categories" sectionName="الأقسام">
                              <CategoriesPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/article/:slug"
                          element={
                            <SectionGuard controlId="articles" sectionName="المقالات">
                              <ArticlePage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/category/:slug"
                          element={
                            <SectionGuard controlId="categories" sectionName="الأقسام">
                              <CategoryPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/poetry"
                          element={
                            <SectionGuard controlId="poetry" sectionName="الشعر الفصيح">
                              <PoetryPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/iraqi-poetry"
                          element={
                            <SectionGuard controlId="iraqi_poetry" sectionName="الشعر الشعبي العراقي">
                              <IraqiPoetryPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/poets"
                          element={
                            <SectionGuard controlId="poets" sectionName="موسوعة الشعراء">
                              <PoetsPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/poets/work/:id"
                          element={
                            <SectionGuard controlId="poets" sectionName="موسوعة الشعراء">
                              <WorkDetailPage ownerType="poet" />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/poet/:slug"
                          element={
                            <SectionGuard controlId="poets" sectionName="موسوعة الشعراء">
                              <PoetProfilePage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/figures"
                          element={
                            <SectionGuard controlId="figures" sectionName="موسوعة الشخصيات">
                              <FiguresPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/figures/category/:mainId"
                          element={
                            <SectionGuard controlId="figures" sectionName="موسوعة الشخصيات">
                              <FiguresPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/figures/category/:mainId/:subId"
                          element={
                            <SectionGuard controlId="figures" sectionName="موسوعة الشخصيات">
                              <FiguresPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/figures/work/:id"
                          element={
                            <SectionGuard controlId="figures" sectionName="موسوعة الشخصيات">
                              <WorkDetailPage ownerType="figure" />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/figure/:slug"
                          element={
                            <SectionGuard controlId="figures" sectionName="موسوعة الشخصيات">
                              <FigureProfilePage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/submit-poem"
                          element={
                            <SectionGuard controlId="submit_poem" sectionName="قدّم قصيدتك">
                              <SubmitPoemPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/authors"
                          element={
                            <SectionGuard controlId="authors" sectionName="الكتّاب والشعراء">
                              <AuthorsPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/author/:slug"
                          element={
                            <SectionGuard controlId="authors" sectionName="الكتّاب والشعراء">
                              <AuthorProfilePage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/podcasts"
                          element={
                            <SectionGuard controlId="podcasts" sectionName="البودكاست">
                              <PodcastsPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/podcast/:slug"
                          element={
                            <SectionGuard controlId="podcasts" sectionName="البودكاست">
                              <PodcastEpisodeDetailPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/audio"
                          element={
                            <SectionGuard controlId="audio" sectionName="الأغاني والشعر الصوتي">
                              <AudioWorksPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/audio/:slug"
                          element={
                            <SectionGuard controlId="audio" sectionName="الأغاني والشعر الصوتي">
                              <AudioWorkDetailPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/videos"
                          element={
                            <SectionGuard controlId="videos" sectionName="المرئيات">
                              <VideosPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/video/:slug"
                          element={
                            <SectionGuard controlId="videos" sectionName="المرئيات">
                              <VideoDetailPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/search"
                          element={
                            <SectionGuard controlId="search" sectionName="البحث في الأرشيف">
                              <SearchPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/ask"
                          element={
                            <SectionGuard controlId="ask" sectionName="اسأل المساحة">
                              <React.Suspense
                                fallback={
                                  <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-ink-muted">
                                    جارٍ تحميل اسأل المساحة...
                                  </div>
                                }
                              >
                                <AskAlmasahaPage />
                              </React.Suspense>
                            </SectionGuard>
                          }
                        />
                        <Route path="/auth" element={<AuthPage />} />
                        <Route path="/profile" element={<ProfilePage />} />
                        <Route
                          path="/library"
                          element={
                            <SectionGuard controlId="library" sectionName="مكتبتي">
                              <LibraryPage />
                            </SectionGuard>
                          }
                        />
                        <Route path="/notifications" element={<NotificationsPage />} />
                        <Route
                          path="/join"
                          element={
                            <SectionGuard controlId="join" sectionName="انضم إلى المساحة">
                              <JoinWritersPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/contact"
                          element={
                            <SectionGuard controlId="contact" sectionName="اتصل بنا">
                              <ContactPage />
                            </SectionGuard>
                          }
                        />
                        <Route path="/admin" element={<AdminDashboard />} />
                        <Route
                          path="/about"
                          element={
                            <SectionGuard controlId="about" sectionName="من نحن">
                              <StaticPage page="about" />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/founder"
                          element={
                            <SectionGuard controlId="founder" sectionName="المؤسس والمدير">
                              <FounderPage />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/editorial-board"
                          element={
                            <SectionGuard controlId="editorial_board" sectionName="هيئة التحرير">
                              <StaticPage page="editorial-board" />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/privacy"
                          element={
                            <SectionGuard controlId="policies" sectionName="السياسات">
                              <StaticPage page="privacy" />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/terms"
                          element={
                            <SectionGuard controlId="policies" sectionName="السياسات">
                              <StaticPage page="terms" />
                            </SectionGuard>
                          }
                        />
                        <Route
                          path="/editorial-policy"
                          element={
                            <SectionGuard controlId="policies" sectionName="السياسات">
                              <StaticPage page="editorial-policy" />
                            </SectionGuard>
                          }
                        />
                        <Route path="*" element={<NotFoundPage />} />
                      </Routes>
                    </MainLayout>
                    <GlobalAudioDock />
                  </BrowserRouter>
                </AiStatusProvider>
              </AudioPlayerProvider>
            </SiteControlProvider>
          </SiteSettingsProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
