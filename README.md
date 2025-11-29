# Bible MCP Server

An MCP (Model Context Protocol) server that provides access to Bible verses and footnotes from a SQLite database.

## Features

- **Get Verse Content**: Retrieve specific Bible verses by reference
- **Get Chapter Content**: Retrieve entire Bible chapters
- **Get Footnotes**: Access detailed study footnotes for verses
- **Multiple Translations**: Support for various Bible translations including Traditional Chinese, Simplified Chinese, KJV English, Darby English, and more

## Supported Translations

- `big5` - Traditional Chinese Union Version
- `gb` - Simplified Chinese
- `kjv` - King James Version (English)
- `darby` - Darby Bible (English)
- `rcv` - Recovery Version (English)
- `korean` - Korean Translation
- `cuv_big5` - Chinese Union Version Big5

## Installation

The server is automatically registered in the MCP configuration and should be available after setup.

## Usage

### Get a Verse
Reference formats supported:
- `"Genesis 1:1"` - Full book name
- `"Gen 1:1"` - Book abbreviation
- `"1:1"` - Chapter and verse (assumes current book context)

Example:
```javascript
{
  "reference": "Genesis 1:1",
  "translation": "kjv"
}
```

### Get a Chapter
```javascript
{
  "book": "genesis",
  "chapter": 1,
  "translation": "big5"
}
```

### Get Footnotes
```javascript
{
  "reference": "Genesis 1:1"
}
```

## Database

The server connects to a SQLite database (`Bible20240820.sqlite`) that contains:
- Verse content in multiple translations
- Comprehensive footnotes with detailed study notes
- Structured Bible references and cross-references

## MCP Tools

Available tools in this server:
- `get_verse` - Get specific verse content
- `get_chapter` - Get entire chapter content
- `get_footnotes` - Get footnotes for a reference

*Note: Auto-approval settings are configured per-user in their MCP settings.*

## Development

To modify or extend the server:

1. Edit `src/index.ts`
2. Run `npm run build` to compile
3. The server will automatically reload in MCP

## Notes

- The database uses a specific numbering system for verses (chapter_code, section_code, segment_code, unit_code)
- Verse numbering may not always correspond exactly to traditional verse numbers due to translation differences
- Footnotes contain extensive Chinese study material with cross-references
