# Atto-Lang Intelligence Compiler — Language Specification v0.1 (Draft)

**Project:** Atto-Lang Intelligence Compiler (`AttoLang`)  
**File Extension:** `.atto`  
**Compiler Frontend Status:** Lexical & Syntactic grammar plus textual LLVM 18 IR lowering implemented in C++20 (`compiler/`). Semantic analysis and linked native binaries are planned for upcoming milestones.

---

## 1. Lexical Structure

### 1.1 Comments
- Single-line comments: `//` until end of line.
- Block comments: `/* ... */` (supports nesting).

### 1.2 Identifiers
```ebnf
identifier ::= [A-Za-z_][A-Za-z0-9_]*
```

### 1.3 Keywords
`app`, `fn`, `let`, `const`, `return`, `if`, `else`, `while`, `for`, `in`, `struct`, `class`, `interface`, `trait`, `impl`, `import`, `module`, `async`, `await`, `true`, `false`, `Void`, `Int`, `Float`, `Bool`, `String`

### 1.4 Literals
- **Integer:** Decimal digits `0..9` (e.g., `42`, `1024`).
- **Float:** Digits with decimal point `digits '.' digits` (e.g., `3.14159`).
- **Boolean:** `true` | `false`.
- **String:** Double-quoted UTF-8 sequence supporting `\n`, `\t`, `\r`, `\"`, `\\`.

---

## 2. Type System (Syntax v0.1)

Primitive types: `Void`, `Int`, `Float`, `Bool`, `String`.  
Composite & generic syntax:
```ebnf
type_annotation ::= identifier ( "<" type_annotation ( "," type_annotation )* ">" )?
                  | "[" type_annotation "]"
```

---

## 3. Formal Grammar (EBNF)

```ebnf
program        ::= app_decl? import_decl* top_decl* EOF ;

app_decl       ::= "app" STRING_LIT ;
import_decl    ::= "import" ( STRING_LIT | identifier ( "." identifier )* ) ;

top_decl       ::= fn_decl
                 | struct_decl
                 | const_stmt ;

fn_decl        ::= "async"? "fn" identifier "(" param_list? ")" ( "->" type_annotation )? block ;
param_list     ::= param ( "," param )* ;
param          ::= identifier ":" type_annotation ;

struct_decl    ::= ( "struct" | "class" ) identifier "{" field_or_fn* "}" ;
field_or_fn    ::= field_decl | fn_decl ;
field_decl     ::= identifier ":" type_annotation ( "=" expr )? ;

block          ::= "{" stmt* "}" ;

stmt           ::= let_stmt
                 | const_stmt
                 | return_stmt
                 | if_stmt
                 | while_stmt
                 | block
                 | expr_stmt ;

let_stmt       ::= "let" identifier ( ":" type_annotation )? "=" expr ;
const_stmt     ::= "const" identifier ( ":" type_annotation )? "=" expr ;
return_stmt    ::= "return" expr? ;
if_stmt        ::= "if" expr block ( "else" ( if_stmt | block ) )? ;
while_stmt     ::= "while" expr block ;
expr_stmt      ::= expr ;

expr           ::= assignment ;
assignment     ::= logic_or ( "=" assignment )? ;
logic_or       ::= logic_and ( "||" logic_and )* ;
logic_and      ::= equality ( "&&" equality )* ;
equality       ::= comparison ( ( "==" | "!=" ) comparison )* ;
comparison     ::= term ( ( "<" | "<=" | ">" | ">=" ) term )* ;
term           ::= factor ( ( "+" | "-" ) factor )* ;
factor         ::= unary ( ( "*" | "/" | "%" ) unary )* ;
unary          ::= ( "!" | "-" | "await" ) unary | postfix ;
postfix        ::= primary ( "(" arg_list? ")" | "." identifier | "[" expr "]" )* ;
arg_list       ::= expr ( "," expr )* ;
primary        ::= INT_LIT | FLOAT_LIT | STRING_LIT | "true" | "false"
                 | identifier | "(" expr ")" | "[" arg_list? "]" ;
```

---

## 4. Illustrative Valid `.atto` Program

```atto
app "HelloAtto"

fn main() -> Void {
    let name: String = "AttoLang"
    print("Welcome to " + name)
}
```
*Note: In Milestone 2, this program is lexed and parsed into a verified AST by `attoc`. Native execution is scheduled for Milestone 5–6.*
