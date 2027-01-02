import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { SiteSettingsProvider } from './contexts/SiteSettingsContext';
import { SiteControlProvider } from './contexts/SiteControlContext';
import { ToastProvider } from './contexts/ToastContext';
import { AiStatusProvider } from './contexts/AiStatusContext';
import { MainLayout } from './components/layout/MainLayout';
import { SectionGuard } from './components/layout/SectionGuard';
import { HomePage } from './pages/HomePage';

const CategoriesPage = React.lazy(() =>
  import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage }))
);
const ArticlePage = React.lazy(() =>
  import('./pages/ArticlePage').then((m) => ({ default: m.ArticlePage }))
);
const CategoryPage = React.lazy(() =>
  import('./pages/CategoryPage').then((m) => ({ default: m.CategoryPage }))
);
const PoetryPage = React.lazy(() =>
  import('./pages/PoetryPage').then((m) => ({ default: m.PoetryPage }))
);
const IraqiPoetryPage = React.lazy(() =>
  import('./pages/IraqiPoetryPage').then((m) => ({ default: m.IraqiPoetryPage }))
);
const PoetsPage = React.lazy(() =>
  import('./pages/PoetsPage').then((m) => ({ default: m.PoetsPage }))
);
const PoetProfilePage = React.lazy(() =>
  import('./pages/PoetProfilePage').then((m) => ({ default: m.PoetProfilePage }))
);
const FiguresPage = React.lazy(() =>
  import('./pages/FiguresPage').then((m) => ({ default: m.FiguresPage }))
);
const FigureProfilePage = React.lazy(() =>
  import('./pages/FigureProfilePage').then((m) => ({ default: m.FigureProfilePage }))
);
const WorkDetailPage = React.lazy(() =>
  import('./pages/WorkDetailPage').then((m) => ({ default: m.WorkDetailPage }))
);
const CommunityPublishPage = React.lazy(() =>
  import('./pages/CommunityPublishPage').then((m) => ({ default: m.CommunityPublishPage }))
);
const PublicMemberProfilePage = React.lazy(() =>
  import('./pages/PublicMemberProfilePage').then((m) => ({ default: m.PublicMemberProfilePage }))
);
const AuthorsPage = React.lazy(() =>
  import('./pages/AuthorsPage').then((m) => ({ default: m.AuthorsPage }))
);
const AuthorProfilePage = React.lazy(() =>
  import('./pages/AuthorProfilePage').then((m) => ({ default: m.AuthorProfilePage }))
);
const VideosPage = React.lazy(() =>
  import('./pages/VideosPage').then((m) => ({ default: m.VideosPage }))
);
const VideoDetailPage = React.lazy(() =>
  import('./pages/VideoDetailPage').then((m) => ({ default: m.VideoDetailPage }))
);
const SearchPage = React.lazy(() =>
  import('./pages/SearchPage').then((m) => ({ default: m.SearchPage }))
);
const AuthPage = React.lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const ProfilePage = React.lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const LibraryPage = React.lazy(() =>
  import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage }))
);
const NotificationsPage = React.lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const JoinWritersPage = React.lazy(() =>
  import('./pages/JoinWritersPage').then((m) => ({ default: m.JoinWritersPage }))
);
const ContactPage = React.lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const AdminDashboard = React.lazy(() =>
  import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const FounderPage = React.lazy(() =>
  import('./pages/FounderPage').then((m) => ({ default: m.FounderPage }))
);
const StaticPage = React.lazy(() =>
  import('./pages/StaticPages').then((m) => ({ default: m.StaticPage }))
);
const NotFoundPage = React.lazy(() =>
  import('./pages/StaticPages').then((m) => ({ default: m.NotFoundPage }))
);
const AskAlmasahaPage = React.lazy(() => import('./pages/AskAlmasahaPage'));

function RouteLoadingFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center px-4 py-12 text-center text-sm text-ink-muted">
      جارٍ تحميل الصفحة...
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <SiteSettingsProvider>
            <SiteControlProvider>
              <AiStatusProvider>
                <BrowserRouter>
                  <MainLayout>
                    <React.Suspense fallback={<RouteLoadingFallback />}>
                      <Routes>
                        <Route path="/" element={<HomePage />} />
                      <Route path="/news" element={<Navigate to="/" replace />} />
                      <Route path="/news/*" element={<Navigate to="/" replace />} />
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
                        <Route path="/submit-poem" element={<Navigate to="/publish" replace />} />
                        <Route path="/publish" element={<CommunityPublishPage />} />
                        <Route path="/member/:identifier" element={<PublicMemberProfilePage />} />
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
                        <Route path="/podcasts" element={<Navigate to="/videos" replace />} />
                        <Route path="/podcasts/*" element={<Navigate to="/videos" replace />} />
                        <Route path="/podcast/*" element={<Navigate to="/videos" replace />} />
                        <Route path="/audio" element={<Navigate to="/poetry" replace />} />
                        <Route path="/audio/*" element={<Navigate to="/poetry" replace />} />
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
                    </React.Suspense>
                  </MainLayout>
                  </BrowserRouter>
                </AiStatusProvider>
            </SiteControlProvider>
          </SiteSettingsProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
