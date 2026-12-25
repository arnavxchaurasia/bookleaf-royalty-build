import { type Author, type Book } from "../domain/entities.js";
import { type Result } from "../domain/result.js";

export interface AuthorRepository {
  getAll(): Promise<Result<Author[]>>;
}

export interface BookRepository {
  getAll(): Promise<Result<Book[]>>;
  byAuthor(authorKey: string): Promise<Result<Book[]>>;
}
