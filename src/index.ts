#!/usr/bin/env node

/**
 * Bible MCP Server
 * Provides access to Bible verses and footnotes from SQLite database
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Book mappings: common names/abbreviations to chapter_codes
const BOOK_MAP: { [key: string]: number } = {
  // Full names
  'genesis': 1, 'exodus': 2, 'leviticus': 3, 'numbers': 4, 'deuteronomy': 5,
  'joshua': 6, 'judges': 7, 'ruth': 8, '1samuel': 9, '2samuel': 10,
  '1kings': 11, '2kings': 12, '1chronicles': 13, '2chronicles': 14,
  'ezra': 15, 'nehemiah': 16,
  'proverbs': 20, 'ecclesiastes': 21, 'songofsongs': 22, 'songofsolomon': 22,
  'isaiah': 23, 'jeremiah': 24, 'lamentations': 25, 'ezekiel': 26,
  'daniel': 27, 'hosea': 28, 'joel': 29, 'amos': 30, 'obadiah': 31,
  'jonah': 32, 'micah': 33, 'nahum': 34, 'habakkuk': 35, 'zephaniah': 36,
  'haggai': 37, 'zechariah': 38, 'malachi': 39,
  'matthew': 40, 'mark': 41, 'luke': 42, 'john': 43, 'acts': 44,
  'romans': 45, '1corinthians': 46, '2corinthians': 47, 'galatians': 48,
  'ephesians': 49, 'philippians': 50, 'colossians': 51, '1thessalonians': 52,
  '2thessalonians': 53, '1timothy': 54, '2timothy': 55, 'titus': 56,
  'philemon': 57, 'hebrews': 58, 'james': 59, '1peter': 60, '2peter': 61,
  '1john': 62, '2john': 63, '3john': 64, 'jude': 65, 'revelation': 66,

  // Abbreviations
  'gen': 1, 'exo': 2, 'lev': 3, 'num': 4, 'deu': 5, 'jos': 6, 'jdg': 7, 'rut': 8,
  '1sa': 9, '2sa': 10, '1ki': 11, '2ki': 12, '1ch': 13, '2ch': 14, 'ezr': 15,
  'neh': 16, 'est': 17, 'job': 18, 'psa': 19, 'pro': 20, 'ecc': 21, 'sos': 22,
  'isa': 23, 'jer': 24, 'lam': 25, 'eze': 26, 'dan': 27, 'hos': 28, 'joe': 29,
  'amo': 30, 'oba': 31, 'jon': 32, 'mic': 33, 'nah': 34, 'hab': 35, 'zep': 36,
  'hag': 37, 'zec': 38, 'mal': 39, 'mat': 40, 'mar': 41, 'luk': 42, 'joh': 43,
  'act': 44, 'rom': 45, '1co': 46, '2co': 47, 'gal': 48, 'eph': 49, 'phi': 50,
  'col': 51, '1th': 52, '2th': 53, '1ti': 54, '2ti': 55, 'tit': 56, 'phm': 57,
  'heb': 58, 'jam': 59, '1pe': 60, '2pe': 61, '1jo': 62, '2jo': 63, '3jo': 64,
  'jud': 65, 'rev': 66
};

// Translation mappings
const TRANSLATION_MAP: { [key: string]: string } = {
  'big5': 'verse_all_final_big5_06', // Traditional Chinese
  'gb': 'verse_all_final_gb_26',     // Simplified Chinese
  'kjv': 'kjv_eng_17',               // KJV English
  'darby': 'darby_eng_18',           // Darby English
  'rcv': 'rcv_verse_eng_all_19',     // Recovery Version English
  'korean': 'Korean_Rcv_57',         // Korean
  'cuv_big5': 'cuv_big5_16',         // Chinese Union Version Big5
};

class BibleServer {
  private server: Server;
  private db: sqlite3.Database;

  constructor(dbPath: string) {
    this.db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
      if (err) {
        console.error('Failed to open database:', err);
        throw err;
      }
    });

    this.server = new Server(
      {
        name: "bible-server",
        version: "0.1.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupToolHandlers();
  }

  private parseReference(reference: string | undefined): { bookCode: number; chapter: number; verse?: number } {
    if (!reference) {
      throw new McpError(ErrorCode.InvalidRequest, "Reference is required");
    }

    // Parse formats like: "Genesis 1:1", "Gen 1:1", "Genesis 1", "Gen:1:1"
    const cleanRef = reference.toLowerCase().trim();

    // Try to match patterns with regex
    const fullMatch = cleanRef.match(/^(.+?)\s+(\d+):(\d+)$/); // Book Ch:V
    if (fullMatch) {
      const [, bookPart, chapterStr, verseStr] = fullMatch;
      const chapter = parseInt(chapterStr);
      const verse = parseInt(verseStr);
      const bookCode = BOOK_MAP[bookPart] || BOOK_MAP[bookPart + chapterStr] || 1;
      return { bookCode, chapter, verse };
    }

    const abbrMatch = cleanRef.match(/^(.+?)(\d+):(\d+)$/); // BookCh:V (no space)
    if (abbrMatch) {
      const [, bookPart, chapterStr, verseStr] = abbrMatch;
      const chapter = parseInt(chapterStr);
      const verse = parseInt(verseStr);
      const bookCode = BOOK_MAP[bookPart] || BOOK_MAP[bookPart + chapterStr] || 1;
      return { bookCode, chapter, verse };
    }


    const chapterOnlyMatch = cleanRef.match(/^(.+?)\s+(\d+)$/); // Book Ch
    if (chapterOnlyMatch) {
      const [, bookPart, chapterStr] = chapterOnlyMatch;
      const chapter = parseInt(chapterStr);
      const bookCode = BOOK_MAP[bookPart] || 1;
      return { bookCode, chapter, verse: undefined };
    }

    // Fallback to simple parsing for edge cases
    const parts = cleanRef.replace(/\s+/g, '').split(/[:，]/);
    let bookCode = 1;
    let chapter = 1;
    let verse: number | undefined;

    if (parts.length >= 2) {
      // Find the book name vs chapter:verse part
      const lastPart = parts[parts.length - 1];
      const versePart = parts.length > 2 ? parts[parts.length - 2] + ':' + lastPart : parts[0] + ':' + lastPart;

      let bookName = '';
      if (parts.length === 2) {
        // Could be "Book1" or "1" - try to identify book
        const firstPart = parts[0];
        bookName = firstPart.replace(/\d+$/, '');
        const chapterCandidate = firstPart.match(/(\d+)$/);
        if (chapterCandidate) {
          chapter = parseInt(chapterCandidate[1]);
        }
      } else {
        bookName = parts.slice(0, -2).join('');
        const verseMatch = `${parts[parts.length - 2]}:${lastPart}`.match(/(\d+):(\d+)/);
        if (verseMatch) {
          chapter = parseInt(verseMatch[1]);
          verse = parseInt(verseMatch[2]);
        }
      }

      if (bookName) {
        const mappedBook = BOOK_MAP[bookName.toLowerCase()];
        if (mappedBook) {
          bookCode = mappedBook;
        }
      }
    }

    return { bookCode, chapter, verse };
  }

  private getVerseRowNumbers(bookCode: number, chapter: number, startVerse?: number, endVerse?: number): Promise<number[]> {
    const tableName = TRANSLATION_MAP['kjv']; // Using KJV structure for now
    return new Promise((resolve, reject) => {
      let query = `SELECT ROW_NUMBER() OVER (ORDER BY segment_code, unit_code) as row_num
                   FROM ${tableName}
                   WHERE chapter_code = ? AND section_code = ?`;
      let params: any[] = [bookCode, chapter];

      if (startVerse !== undefined) {
        // This is approximate - we'd need to map verse numbers to row numbers
        // For now, assume verse = row number - 1 or similar
        query += ` LIMIT ?, ${endVerse ? endVerse - startVerse + 1 : 1}`;
        params.push(startVerse - 1);
      }

      this.db.all(query, params, (err, rows: any[]) => {
        if (err) return reject(err);
        resolve(rows.map(r => r.row_num));
      });
    });
  }

  private async getVerseContent(bookCode: number, chapter: number, verse?: number, translation = 'big5'): Promise<string> {
    const tableName = TRANSLATION_MAP[translation] || TRANSLATION_MAP['big5'];
    return new Promise((resolve, reject) => {
      if (verse !== undefined) {
        // For specific verse: segment_code = verse number, unit_code = 0
        const query = `SELECT * FROM ${tableName} WHERE chapter_code = ? AND section_code = ? AND segment_code = ? AND unit_code = 0`;
        this.db.get(query, [bookCode, chapter, verse], (err, row: any) => {
          if (err) return reject(err);
          if (!row) {
            return reject(new McpError(ErrorCode.InvalidRequest, `Verse ${verse} not found in ${this.getBookName(bookCode)} ${chapter}`));
          }
          resolve(row.content || '');
        });
      } else {
        // Return whole chapter - get all verses ordered by segment_code
        const query = `SELECT * FROM ${tableName} WHERE chapter_code = ? AND section_code = ? ORDER BY segment_code, unit_code`;
        this.db.all(query, [bookCode, chapter], (err, rows: any[]) => {
          if (err) return reject(err);
          if (rows.length === 0) {
            return reject(new McpError(ErrorCode.InvalidRequest, `No verses found for ${this.getBookName(bookCode)} ${chapter}`));
          }

          const content = rows.map((row, index) => `${row.segment_code}. ${row.content}`).join('\n');
          resolve(content);
        });
      }
    });
  }

  private async getFootnotes(bookCode: number, chapter: number, verse?: number): Promise<any[]> {
    return new Promise((resolve, reject) => {
      if (verse !== undefined) {
        // Direct verse filtering using segment_code = verse number
        // VERIFIED: This gives exactly the footnotes for that verse
        const query = `
          SELECT * FROM footnote_all_big5_09
          WHERE chapter_code = ? AND section_code = ? AND segment_code = ?
          ORDER BY note_loc, note_num
        `;
        this.db.all(query, [bookCode, chapter, verse], (err, rows: any[]) => {
          if (err) return reject(err);
          resolve(rows);
        });
      } else {
        // Get all footnotes for the chapter
        const query = `SELECT * FROM footnote_all_big5_09 WHERE chapter_code = ? AND section_code = ? ORDER BY segment_code, note_loc, note_num`;
        this.db.all(query, [bookCode, chapter], (err, rows: any[]) => {
          if (err) return reject(err);
          resolve(rows);
        });
      }
    });
  }

  private getBookName(bookCode: number): string {
    const bookNames = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
      'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings', '2 Kings',
      '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms',
      'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
      'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah',
      'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
      'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians',
      'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians',
      '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter',
      '1 John', '2 John', '3 John', 'Jude', 'Revelation'];

    return bookNames[bookCode - 1] || `Book ${bookCode}`;
  }

  private setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'get_verse',
          description: 'Get Bible verse content by reference',
          inputSchema: {
            type: 'object',
            properties: {
              reference: {
                type: 'string',
                description: 'Bible reference (e.g., "Genesis 1:1", "Gen 1:1", "1:1")'
              },
              translation: {
                type: 'string',
                enum: ['big5', 'gb', 'kjv', 'darby', 'rcv', 'korean', 'cuv_big5'],
                default: 'big5',
                description: 'Translation to use'
              }
            },
            required: ['reference']
          }
        },
        {
          name: 'get_chapter',
          description: 'Get entire Bible chapter content',
          inputSchema: {
            type: 'object',
            properties: {
              book: {
                type: 'string',
                description: 'Book name or abbreviation (optional, defaults to last used)'
              },
              chapter: {
                type: 'number',
                description: 'Chapter number'
              },
              translation: {
                type: 'string',
                enum: ['big5', 'gb', 'kjv', 'darby', 'rcv', 'korean', 'cuv_big5'],
                default: 'big5',
                description: 'Translation to use'
              }
            },
            required: ['book', 'chapter']
          }
        },
        {
          name: 'get_footnotes',
          description: 'Get footnotes for a Bible reference',
          inputSchema: {
            type: 'object',
            properties: {
              reference: {
                type: 'string',
                description: 'Bible reference (e.g., "Genesis 1:1")'
              }
            },
            required: ['reference']
          }
        }
      ]
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        switch (request.params.name) {
          case 'get_verse': {
            const { reference, translation = 'big5' } = request.params.arguments as any;
            const { bookCode, chapter, verse } = this.parseReference(reference);

            const content = await this.getVerseContent(bookCode, chapter, verse, translation);

            return {
              content: [{
                type: 'text',
                text: `${this.getBookName(bookCode)} ${chapter}:${verse} (${translation.toUpperCase()})\n${content}`
              }]
            };
          }

          case 'get_chapter': {
            const { book, chapter, translation = 'big5' } = request.params.arguments as any;
            const bookCode = BOOK_MAP[book.toLowerCase()] || 1;

            const content = await this.getVerseContent(bookCode, chapter, undefined, translation);

            return {
              content: [{
                type: 'text',
                text: `${this.getBookName(bookCode)} ${chapter} (${translation.toUpperCase()})\n\n${content}`
              }]
            };
          }

          case 'get_footnotes': {
            const { reference } = request.params.arguments as any;
            const { bookCode, chapter, verse } = this.parseReference(reference);

            console.error(`DEBUG: reference=${reference}, bookCode=${bookCode}, chapter=${chapter}, verse=${verse}`);

            const footnotes = await this.getFootnotes(bookCode, chapter, verse);

            const formattedFootnotes = footnotes.map((note, index) =>
              `${index + 1}. ${note.note_content}`
            ).join('\n\n');

            return {
              content: [{
                type: 'text',
                text: `Footnotes for ${this.getBookName(bookCode)} ${chapter}${verse ? `:${verse}` : ''}:\n\n${formattedFootnotes || 'No footnotes found.'}`
              }]
            };
          }

          default:
            throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${request.params.name}`);
        }
      } catch (error) {
        if (error instanceof McpError) {
          throw error;
        }
        console.error('Tool error:', error);
        throw new McpError(ErrorCode.InternalError, `Internal error: ${(error as Error).message}`);
      }
    });
  }

  async run() {
    this.server.onerror = (error) => console.error('[MCP Error]', error);
    process.on('SIGINT', async () => {
      await this.server.close();
      process.exit(0);
    });

    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Bible MCP server running on stdio');
  }

  close() {
    this.db.close();
  }
}

async function main() {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);

  // Use the database from the working directory
  const dbPath = join('/Users/hananiah/Developer/bible-MCP-server', 'Bible20240820.sqlite');

  const server = new BibleServer(dbPath);
  await server.run();
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});
