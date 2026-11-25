import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const details =
        typeof exceptionResponse === 'string'
          ? { message: exceptionResponse }
          : exceptionResponse;

      response.status(statusCode).json({
        statusCode,
        message:
          typeof details === 'object' &&
          details !== null &&
          'message' in details
            ? details.message
            : exception.message,
        error:
          typeof details === 'object' && details !== null && 'error' in details
            ? details.error
            : exception.name,
        ...(typeof details === 'object' && details !== null && 'code' in details
          ? { code: details.code }
          : {}),
        ...(typeof details === 'object' &&
        details !== null &&
        'existingPatientId' in details
          ? { existingPatientId: details.existingPatientId }
          : {}),
        ...(typeof details === 'object' &&
        details !== null &&
        'matchingPatients' in details
          ? { matchingPatients: details.matchingPatients }
          : {}),
        ...(typeof details === 'object' &&
        details !== null &&
        'current' in details
          ? { current: details.current }
          : {}),
      });
      return;
    }

    this.logger.error(
      'Unhandled exception',
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      error: 'Internal Server Error',
    });
  }
}
