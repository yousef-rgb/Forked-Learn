import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { I18nProvider, useI18n } from './i18n'
import { ThemeProvider } from './store/theme'
import { ToastProvider } from './store/toast'
import { GameProvider } from './store/game'
import { MasarProvider } from './store/masar'
import { CertificatesProvider } from './store/certificates'
import { CelebrationProvider } from './components/Celebration'
import { AuthProvider } from './store/auth'
import { MarketingLayout } from './layouts/MarketingLayout'
import { AppLayout } from './layouts/AppLayout'
import { AuthLayout, GuestOnly, RequireAuth } from './layouts/AuthLayout'
import { Skeleton, PixelIcon, ButtonLink } from './components/ui'
import { RouteSeo } from './seo/Seo'

const Landing = lazy(() => import('./pages/Landing'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Assistant = lazy(() => import('./pages/Assistant'))
const ImageStudio = lazy(() => import('./pages/ImageStudio'))
const CodeLab = lazy(() => import('./pages/CodeLab'))
const ProjectStudio = lazy(() => import('./pages/ProjectStudio'))
const QuestMap = lazy(() => import('./pages/QuestMap'))
// Play Area: its own chunks, loaded only when the student opens /app/play
const PlayLayout = lazy(() => import('./features/play/pages/PlayLayout'))
const PlayHome = lazy(() => import('./features/play/pages/PlayHome'))
const PlayWorld = lazy(() => import('./features/play/pages/PlayWorld'))
const StationHub = lazy(() => import('./features/play/games/StationHub'))
const StationGame = lazy(() => import('./features/play/games/StationGame'))
const PlayGames = lazy(() => import('./features/play/pages/PlayGames'))
const PlayAchievements = lazy(() => import('./features/play/pages/PlayAchievements'))
const PlayProgress = lazy(() => import('./features/play/pages/PlayProgress'))
const ByteFactory = lazy(() => import('./features/play/arcade/ByteFactory'))
const PlayGame = lazy(() => import('./features/play/pages/PlayGame'))
const PlayLevel = lazy(() => import('./features/play/pages/PlayLevel'))
const Lesson = lazy(() => import('./pages/Lesson'))
const Profile = lazy(() => import('./pages/Profile'))
const Leaderboard = lazy(() => import('./pages/Leaderboard'))
const Settings = lazy(() => import('./pages/Settings'))
const ResourcesPage = lazy(() => import('./pages/Resources'))
const MasarHome = lazy(() => import('./pages/masar/MasarHome'))
const MasarTrack = lazy(() => import('./pages/masar/MasarTrack'))
const MasarLesson = lazy(() => import('./pages/masar/MasarLesson'))
const MasarCertificate = lazy(() => import('./pages/masar/MasarCertificate'))
const Login = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Login })))
const Signup = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Signup })))
const Forgot = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Forgot })))
const Reset = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Reset })))
const AddPhone = lazy(() => import('./pages/Auth').then((m) => ({ default: m.AddPhone })))
const Onboarding = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Onboarding })))
const AuthCallback = lazy(() => import('./pages/Auth').then((m) => ({ default: m.AuthCallback })))

/** The old Courses pages now live inside Masar Neonz, so old links and bookmarks keep working. */
function CourseRedirect() { const { id } = useParams(); return <Navigate to={`/app/masar/${id ?? ''}`} replace /> }

const Loading = () => (
  <div className="container" style={{ padding: '48px 24px', display: 'grid', gap: 16 }} role="status" aria-label="Loading">
    <Skeleton h={40} w="50%" />
    <Skeleton h={140} />
    <Skeleton h={140} />
  </div>
)

const NotFound = () => {
  const { t } = useI18n()
  return (
  <div className="container" style={{ padding: '96px 24px', textAlign: 'center', display: 'grid', gap: 16, justifyItems: 'center' }}>
    <PixelIcon name="flag" size={72} />
    <h1>{t('404: Quest not found')}</h1>
    <p className="muted">{t('This path is not on the map.')}</p>
    <ButtonLink to="/" variant="primary">{t('Back to home')}</ButtonLink>
    <Link to="/app">{t('Go to dashboard')}</Link>
  </div>
  )
}

export default function App() {
  return (
    <I18nProvider>
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MasarProvider>
            <GameProvider>
            <CertificatesProvider>
            <CelebrationProvider>
            <BrowserRouter>
              <RouteSeo />
              <Suspense fallback={<Loading />}>
                <Routes>
                  <Route element={<MarketingLayout />}>
                    <Route path="/" element={<Landing />} />
                    <Route path="/ar" element={<Landing />} />
                  </Route>
                  <Route element={<AuthLayout />}>
                    <Route element={<GuestOnly />}>
                      <Route path="/login" element={<Login />} />
                      <Route path="/signup" element={<Signup />} />
                      <Route path="/forgot-password" element={<Forgot />} />
                    </Route>
                    {/* Reached from an email link with a temporary session, so it must not be guest-only. */}
                    <Route path="/reset-password" element={<Reset />} />
                    <Route path="/auth/callback" element={<AuthCallback />} />
                    <Route element={<RequireAuth />}>
                      <Route path="/onboarding" element={<Onboarding />} />
                      <Route path="/onboarding/phone" element={<AddPhone />} />
                    </Route>
                  </Route>
                  <Route path="/app" element={<AppLayout />}>
                    <Route index element={<Dashboard />} />
                    <Route path="assistant" element={<Assistant />} />
                    <Route path="build" element={<ProjectStudio />} />
                    <Route path="studio" element={<ImageStudio />} />
                    <Route path="code" element={<CodeLab />} />
                    <Route path="quests" element={<QuestMap />} />
                    <Route path="play" element={<PlayLayout />}>
                      <Route index element={<PlayWorld />} />
                      <Route path="dashboard" element={<PlayHome />} />
                      <Route path="games" element={<PlayGames />} />
                      <Route path="achievements" element={<PlayAchievements />} />
                      <Route path="progress" element={<PlayProgress />} />
                      <Route path="arcade/byte-factory" element={<ByteFactory />} />
                      <Route path="field" element={<StationHub />} />
                      <Route path="field/:id" element={<StationGame />} />
                      <Route path=":game" element={<PlayGame />} />
                      <Route path=":game/:level" element={<PlayLevel />} />
                    </Route>
                    <Route path="courses" element={<Navigate to="/app/masar" replace />} />
                    <Route path="resources" element={<ResourcesPage />} />
                    <Route path="masar" element={<MasarHome />} />
                    <Route path="masar/:track" element={<MasarTrack />} />
                    <Route path="masar/:track/certificate" element={<MasarCertificate />} />
                    <Route path="masar/:track/:order" element={<MasarLesson />} />
                    <Route path="course/:id" element={<CourseRedirect />} />
                    <Route path="lesson/:id" element={<Lesson />} />
                    <Route path="leaderboard" element={<Leaderboard />} />
                    <Route path="profile" element={<Profile />} />
                    <Route path="settings" element={<Settings />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
            </CelebrationProvider>
            </CertificatesProvider>
            </GameProvider>
          </MasarProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
    </I18nProvider>
  )
}
