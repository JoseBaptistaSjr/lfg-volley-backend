// Nenhum teste E2E pode chamar a Expo Push API de verdade.
beforeEach(() => {
  jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ data: [] }),
  } as unknown as Response);
});

afterEach(() => {
  jest.restoreAllMocks();
});
