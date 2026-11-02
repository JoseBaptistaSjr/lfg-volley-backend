// Jogador disponível para login em AUTH_MODE=demo.
// O id também é o token: Authorization: Bearer <id>.
export class DemoUserResponseDto {
  id: string;
  name: string;
  self_level: string;
}
