import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastContainer } from "react-toastify";
import ErrorBoundary from "./components/ErrorBoundary";
import ProtectedRoute from "./components/ProtectedRoute";
import AssistantRedirect, { ASSISTANT_ROUTE } from "./components/agent/assistantRoute";
import { AGENT_CONSENT_ROUTE } from "./components/connections/pendingAgentConsent";
import { useSilentRefresh } from "./hooks/useSilentRefresh";
import CelebrationOverlay from "./components/celebration/CelebrationOverlay";
import { ToastCloseButton, ToastTypeIcon } from "./lib/notify";
import { useIsDesktop } from "./hooks/useIsDesktop";

// Route-level code splitting: each page is its own chunk, so the boot bundle
// stays small. The auth pages don't touch the icon registry, which keeps the
// heavy icons/emoji chunks out of the unauthenticated first load entirely —
// they're fetched (then cached) when the first authenticated page mounts.
const Login = lazy(() => import("./pages/authentication/login/login"));
const Register = lazy(() => import("./pages/authentication/register/register"));
const ForgotPassword = lazy(() => import("./pages/authentication/forgot/forgot"));
const ResetPassword = lazy(() => import("./pages/authentication/reset/reset"));
const VerifyEmail = lazy(() => import("./pages/authentication/verify/verify"));
const Unsubscribe = lazy(() => import("./pages/notification/unsubscribe"));
const AgentConsent = lazy(() => import("./pages/agentConsent/AgentConsent"));
const Dashboard = lazy(() => import("./pages/dashboard/dashboard"));
const Categories = lazy(() => import("./pages/categories/categories"));
const Habits = lazy(() => import("./pages/habits/habits"));
const Goals = lazy(() => import("./pages/goals/goals"));
const GoalViewer = lazy(() => import("./pages/goals/GoalViewer"));
const Tasks = lazy(() => import("./pages/tasks/Tasks"));
const Routine = lazy(() => import("./pages/routines/routine"));
const Configuration = lazy(() => import("./pages/configuration/Configuration"));
const Focus = lazy(() => import("./pages/focus/Focus"));
const Mood = lazy(() => import("./pages/mood/mood"));
const Calendar = lazy(() => import("./pages/calendar/Calendar"));
const Ideas = lazy(() => import("./pages/ideas/Ideas"));
const SecondBrain = lazy(() => import("./pages/secondBrain/SecondBrain"));
const NotebookHome = lazy(() => import("./pages/notebook/NotebookHome"));
const NotebookReview = lazy(() => import("./pages/notebook/NotebookReview"));
const NotebookPageView = lazy(() => import("./pages/notebook/NotebookPageView"));
const NotebookBoardFocus = lazy(() => import("./pages/notebook/NotebookBoardFocus"));
const NotebookStudyRoom = lazy(() => import("./pages/notebook/NotebookStudyRoom"));
const StudyCycles = lazy(() => import("./pages/notebook/StudyCycles"));
const StudyCycleEditor = lazy(() => import("./pages/notebook/StudyCycleEditor"));
const StudyCycleHistory = lazy(() => import("./pages/notebook/StudyCycleHistory"));
const Feedback = lazy(() => import("./pages/feedback/Feedback"));
// Admin console (KD7): both the gate and the page are lazy, so no ordinary
// user ever downloads the triage interface or its admin API client.
const AdminRoute = lazy(() => import("./components/AdminRoute"));
const AdminFeedback = lazy(() => import("./pages/admin/AdminFeedback"));

/** Full-screen spinner shared by the auth boot check and lazy route loads. */
function FullScreenSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg">
      <div className="text-center text-text">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-border border-t-transparent" />
      </div>
    </div>
  );
}

function AppContent() {
  const authState = useSilentRefresh();
  const isDesktop = useIsDesktop();

  if (authState === "checking") {
    return <FullScreenSpinner />;
  }

  return (
    <>
      <Suspense fallback={<FullScreenSpinner />}>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/auth/verify" element={<VerifyEmail />} />
          {/* Public on purpose: an unsubscribe link has to work for somebody who is not
              signed in, which is most of the population these mails go to. */}
          <Route path="/unsubscribe" element={<Unsubscribe />} />
          {/* An outside agent (Claude, ChatGPT) asking for access. Outside the shell, and it does
              its own signed-in check, because it has to keep the request across the sign-in. */}
          <Route path={AGENT_CONSENT_ROUTE} element={<AgentConsent authState={authState} />} />
          <Route element={<ProtectedRoute authState={authState} />}>
            {/* An address and no page: lands on the dashboard with the assistant's panel open
                in full screen (components/agent/assistantRoute.tsx). */}
            <Route path={ASSISTANT_ROUTE} element={<AssistantRedirect />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/categories" element={<Categories />} />
            <Route path="/habits" element={<Habits />} />
            <Route path="/goals" element={<Goals />} />
            {/* One goal at a time, over the shell like /focus. */}
            <Route path="/goals/view" element={<GoalViewer />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/routines" element={<Routine />} />
            {/* Inside the gate, but the page covers the shell rather than sitting
                inside it. See Focus.tsx. */}
            <Route path="/focus" element={<Focus />} />
            <Route path="/mood" element={<Mood />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/notebook" element={<NotebookHome />} />
            <Route path="/notebook/review" element={<NotebookReview />} />
            {/* The study cycle. Static segments, so they win over /notebook/:pageId. */}
            <Route path="/notebook/cycles" element={<StudyCycles />} />
            <Route path="/notebook/cycles/new" element={<StudyCycleEditor key="new" />} />
            <Route path="/notebook/cycles/:cycleId/edit" element={<StudyCycleEditor key="edit" />} />
            <Route path="/notebook/cycles/:cycleId/history" element={<StudyCycleHistory />} />
            <Route path="/notebook/:pageId" element={<NotebookPageView />} />
            {/* These two cover the shell, like /focus: a board to pan, a room to study in. */}
            <Route path="/notebook/:pageId/board" element={<NotebookBoardFocus />} />
            <Route path="/notebook/:pageId/study" element={<NotebookStudyRoom />} />
            <Route path="/ideas" element={<Ideas />} />
            <Route path="/second-brain" element={<SecondBrain />} />
            <Route path="/configuration" element={<Configuration />} />
            <Route path="/feedback" element={<Feedback />} />
            <Route element={<AdminRoute />}>
              <Route path="/admin/feedback" element={<AdminFeedback />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
      <CelebrationOverlay />
      {/* Top right on desktop, top on a phone; at most three stacked — the fourth
          waits its turn instead of taking over the screen. */}
      <ToastContainer
        position={isDesktop ? "top-right" : "top-center"}
        autoClose={5000}
        limit={3}
        hideProgressBar={false}
        closeOnClick={false}
        pauseOnHover
        draggable
        icon={ToastTypeIcon}
        closeButton={ToastCloseButton}
        className="beyou-toast-container"
        toastClassName="beyou-toast"
        progressClassName="beyou-toast-progress"
      />
    </>
  );
}

function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <ErrorBoundary>
          <div className="font-sans bg-bg text-text">
            <AppContent />
          </div>
        </ErrorBoundary>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
