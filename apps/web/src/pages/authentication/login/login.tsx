// Components
import AuthShell from "../../../components/authentication/AuthShell";
import Input from "../../../components/authentication/input";
import Button from "../../../components/Button";
import FormNotice from "../../../components/authentication/FormNotice";
import GoogleIcon from "../../../components/authentication/googleIcon";
import OidcButtons from "../../../components/authentication/OidcButtons";
// Functions
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "react-toastify";
// Services
import useGoogleLogin from "../../../services/authentication/useGoogleLogin";
import useOidcLogin from "../../../services/authentication/useOidcLogin";
import handleLogin from "../../../services/authentication/useLogin";
import useResendVerification from "../../../services/authentication/useResendVerification";
import { loginSchema } from "@beyou/validation/forms/authSchemas";
import { successRegisterEnter } from "@beyou/state/authentication/registerSlice";
import type { OidcLinkRequiredReason } from "@beyou/api";
import { RootState } from "@beyou/state/rootReducer";
import GoogleConnectReturn from "../../../components/connections/GoogleConnectReturn";
import BefreeConnectReturn from "../../../components/connections/BefreeConnectReturn";
import NotionConnectReturn from "../../../components/connections/NotionConnectReturn";
import { readGoogleConnectAnswer } from "../../../components/connections/googleConnectReturn";
import { readBefreeConnectAnswer } from "../../../components/connections/befreeConnectReturn";
import { pendingAgentConsent } from "../../../components/connections/pendingAgentConsent";
import { readNotionConnectAnswer } from "../../../components/connections/notionConnectReturn";
// Assets
import EmailIcon from "../../../assets/authentication/emailIcon.svg?react";
import PasswordIcon from "../../../assets/authentication/passwordIcon.svg?react";
import EyeOpenIcon from "../../../assets/authentication/eyeOpen.svg?react";
import EyeClosedIcon from "../../../assets/authentication/eyeClosed.svg?react";

type LoginFormValues = {
    email: string;
    password: string;
};

function LoginForm() {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const successRegister = useSelector((state: RootState) => state.register.successRegister);

    const [searchParams] = useSearchParams();
    const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
    // An outside agent sent the browser here to ask for access, and nobody was signed in.
    const [agentAsking] = useState(() => pendingAgentConsent() !== null);
    const needsVerification = searchParams.get("verify") === "true";
    const { status: resendStatus, secondsLeft, resend, disabled: resendDisabled } =
        useResendVerification(unverifiedEmail ?? "");

    const {
        control,
        handleSubmit,
        clearErrors,
        formState: { errors }
    } = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema(t)),
        mode: "onBlur",
        defaultValues: {
            email: "",
            password: ""
        }
    });

    // Google Login logic handler. Google is refused for an unverified account too now,
    // and it arrives without an email in hand — the address lives in the OAuth callback,
    // not in the form — so the notice offers resend only once the user has typed one.
    const onGoogleEmailNotVerified = useCallback(() => setUnverifiedEmail(""), []);
    useGoogleLogin(navigate, dispatch, t, onGoogleEmailNotVerified);

    // A federated identity that verified but may not enter on its own. Not an error:
    // the account has to claim the provider from inside, so the notice says so rather
    // than a toast saying the sign-in broke.
    // The reason decides the wording, because the two are not the same news.
    // ACCOUNT_EXISTS means this address already has a Beyou account and the
    // provider has to be attached to it. EMAIL_NOT_TRUSTED means this deployment
    // does not accept that issuer's word on addresses at all, which happens to
    // someone with no Beyou account too -- telling them their account is already
    // linked would be false.
    const [oidcLinkNotice, setOidcLinkNotice] = useState<OidcLinkRequiredReason | null>(null);
    const onOidcLinkRequired = useCallback(
        (reason: OidcLinkRequiredReason) => setOidcLinkNotice(reason),
        [],
    );
    useOidcLogin(navigate, dispatch, t, onOidcLinkRequired);

    useEffect(() => {
        if (!successRegister) return;
        toast.success(t("SuccessRegisterPhrase"));
        dispatch(successRegisterEnter(false));
    }, [successRegister, dispatch, i18n.language]);

    const onSubmit = async (values: LoginFormValues) => {
        clearErrors("root");
        setUnverifiedEmail(null);
        const errorMessage = await handleLogin(values.email, values.password, t, dispatch, navigate);
        if (errorMessage) {
            if (errorMessage === t("EmailNotVerifiedError")) {
                setUnverifiedEmail(values.email);
            } else {
                toast.error(errorMessage);
            }
        }
    };

    return (
        <AuthShell
            title={`${t("Welcome")} ${t("Back!")}`}
            subtitle={t("LoginSubtitle")}
            footer={
                <>
                    {t("NewHere")}{" "}
                    <Link to="/register" className="font-semibold text-accent hover:underline">
                        {t("ToRegister")}
                    </Link>
                </>
            }
        >

                    {needsVerification && (
                        <FormNotice
                            tone="success"
                            title={t("EmailVerificationSentTitle")}
                            message={t("EmailVerificationSentMessage")}
                            className="mt-4"
                        />
                    )}

                    {agentAsking && (
                        <FormNotice
                            tone="info"
                            title={t("AgentConsentSignInTitle")}
                            message={t("AgentConsentSignInMessage")}
                            className="mt-4"
                        />
                    )}

                    {unverifiedEmail !== null && (
                        <FormNotice
                            tone={resendStatus === "sent" ? "success" : "error"}
                            title={t("EmailNotVerifiedTitle")}
                            message={
                                resendStatus === "sent"
                                    ? t("ResendVerificationSent")
                                    : resendStatus === "error"
                                      ? t("ResendVerificationError")
                                      : t("EmailNotVerifiedMessage")
                            }
                            className="mt-4"
                            action={
                                unverifiedEmail ? (
                                    <button
                                        type="button"
                                        onClick={resend}
                                        disabled={resendDisabled}
                                        data-testid="resend-verification"
                                        className="text-[12.5px] font-semibold text-accent underline underline-offset-2 disabled:no-underline disabled:opacity-60"
                                    >
                                        {resendStatus === "sending"
                                            ? t("ResendVerificationSending")
                                            : secondsLeft > 0
                                              ? t("ResendVerificationWait", { seconds: secondsLeft })
                                              : t("ResendVerificationAction")}
                                    </button>
                                ) : null
                            }
                        />
                    )}

                    <form onSubmit={handleSubmit(onSubmit)} className="mt-4 flex flex-col gap-4">
                        <Controller
                            control={control}
                            name="email"
                            render={({ field }) => (
                                <Input
                                    icon1={EmailIcon}
                                    icon2={null}
                                    icon3={null}
                                    label={t("Email")}
                                    required
                                    placeholder={"email@gmail.com"}
                                    inputType={"text"}
                                    seePasswordIconAlt={""}
                                    data={field.value}
                                    setData={field.onChange}
                                    errorMessage={errors.email?.message ?? ""}
                                    testId="login-email-input"
                                />
                            )}
                        />

                        <Controller
                            control={control}
                            name="password"
                            render={({ field }) => (
                                <Input
                                    icon1={PasswordIcon}
                                    label={t("Password")}
                                    required
                                    placeholder={"xxxxxxxx"}
                                    inputType={"password"}
                                    icon2={EyeClosedIcon}
                                    icon3={EyeOpenIcon}
                                    seePasswordIconAlt={t("EyeToSeePassword")}
                                    data={field.value}
                                    setData={field.onChange}
                                    errorMessage={errors.password?.message ?? ""}
                                    testId="login-password-input"
                                />
                            )}
                        />

                        <Link
                            to="/forgot-password"
                            className="-mt-1 self-end text-xs text-text-2 hover:text-accent"
                        >
                            {t("ForgotPassword")}
                        </Link>

                        <Button
                            text={t("Enter")}
                            mode="primary"
                            size="big"
                            type="submit"
                            testId="login-submit"
                            className="w-full"
                        />
                    </form>

            {oidcLinkNotice && (
                <FormNotice
                    tone="info"
                    title={t(oidcLinkNotice === "ACCOUNT_EXISTS"
                        ? "OidcAccountExistsTitle" : "OidcNotAvailableTitle")}
                    message={t(oidcLinkNotice === "ACCOUNT_EXISTS"
                        ? "OidcAccountExistsMessage" : "OidcNotAvailableMessage")}
                />
            )}

            <GoogleIcon />
            <OidcButtons />
        </AuthShell>
    );
}

/**
 * `/` is the sign-in page, and it is also the one address Google is allowed to send a browser
 * back to. Four different trips return here with the same `?code=&state=`: signing in with
 * Google, connecting Google to the assistant (Connected apps), and connecting beFree or Notion
 * there.
 *
 * A connection's `state` carries a prefix a sign-in's never has (`gconn.` for Google, `bfconn.`
 * for beFree, `ntconn.` for Notion), so it is checked first and handled apart, and the form
 * with its sign-in hooks is not mounted at all for it. That is
 * what keeps the sign-in flow untouched: `useGoogleLogin` never sees a state it would report
 * as a forgery, and never spends a code that was not meant for it.
 */
function Login() {
    const { search } = useLocation();
    const answer = useMemo(() => readGoogleConnectAnswer(search), [search]);
    const befreeAnswer = useMemo(() => readBefreeConnectAnswer(search), [search]);
    const notionAnswer = useMemo(() => readNotionConnectAnswer(search), [search]);
    if (answer) return <GoogleConnectReturn answer={answer} />;
    if (befreeAnswer) return <BefreeConnectReturn answer={befreeAnswer} />;
    if (notionAnswer) return <NotionConnectReturn answer={notionAnswer} />;
    return <LoginForm />;
}

export default Login;
