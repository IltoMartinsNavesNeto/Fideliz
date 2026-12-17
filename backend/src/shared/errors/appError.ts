export class AppError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;

  constructor(statusCode: number, errorCode: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export const badRequest = (errorCode: string, message: string) => new AppError(400, errorCode, message);
export const unauthorized = (message = 'Sua sessão expirou. Entre novamente.') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'Você não tem permissão para isso.') => new AppError(403, 'forbidden', message);
export const notFound = (resourceName: string) => new AppError(404, 'notFound', `${resourceName} não encontrado(a).`);
export const conflict = (errorCode: string, message: string) => new AppError(409, errorCode, message);
