// O login com Google volta para a origem do site (é o endereço que o login gerenciado aceita),
// mas o jogo fica em /jogar. A página inicial repassa a volta para lá, com tudo que veio junto.

/** Marca gravada antes de abrir o login. */
export const OAUTH_RETURN_KEY = "nexus:oauth-return";

const AUTH_PARAMS = /(^|[?#&])(access_token|refresh_token|code|error|error_description)=/;

/** Para onde a página inicial deve mandar esta visita (null = fica). */
export function oauthForward(search: string, hash: string, marked: boolean): string | null {
  if (!marked && !AUTH_PARAMS.test(search) && !AUTH_PARAMS.test(hash)) return null;
  return `/jogar${search}${hash}`;
}
