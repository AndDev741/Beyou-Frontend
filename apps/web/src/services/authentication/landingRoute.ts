/**
 * Where a person lands after signing in.
 *
 * The assistant is the first screen. The exception is an account that has not finished the
 * onboarding tutorial: the tutorial is anchored on the dashboard (its spotlight measures the
 * dashboard's own elements), and the assistant stays hidden until it is done, so a new account
 * still lands there.
 *
 * One function for the three ways in (password, Google, a federated provider), read straight
 * off the login answer. The `perfil` slice holds the same flag, but it is filled by a dispatch
 * in the same tick as the navigation, and a rule read from the payload cannot race it.
 */
export const ASSISTANT_LANDING = "/assistant";
export const TUTORIAL_LANDING = "/dashboard";

export function landingRoute(user: { isTutorialCompleted?: boolean | null } | null | undefined): string {
    return user?.isTutorialCompleted ? ASSISTANT_LANDING : TUTORIAL_LANDING;
}
