// SPDX-License-Identifier: Apache-2.0
use serde::Deserialize;
use serde_json::{json, Value as Json};
use sqlparser::ast::{
    BinaryOperator, Expr, FromTable, GroupByExpr, LimitClause, ObjectType, SetExpr, Spanned,
    Statement, Value,
};
use sqlparser::dialect::{
    Dialect, GenericDialect, MsSqlDialect, MySqlDialect, PostgreSqlDialect, SQLiteDialect,
};
use sqlparser::parser::Parser;
use std::io::{self, BufRead, Read};
use std::time::Instant;

#[derive(Deserialize)]
struct Input {
    dialect: String,
    lengths: Vec<usize>,
}

fn integer(expr: &Expr) -> Option<i64> {
    match expr {
        Expr::Value(value) => match &value.value {
            Value::Number(number, _) => number.parse().ok(),
            _ => None,
        },
        _ => None,
    }
}

fn unbounded(expr: Option<&Expr>) -> bool {
    match expr {
        None => true,
        Some(Expr::BinaryOp {
            left,
            op: BinaryOperator::Eq,
            right,
        }) => integer(left).is_some_and(|value| integer(right) == Some(value)),
        _ => false,
    }
}

fn structure(statement: &Statement) -> String {
    match statement {
        Statement::Query(query) => {
            let SetExpr::Select(select) = query.body.as_ref() else {
                return "set-query".into();
            };
            let (limit, offset) = match &query.limit_clause {
                Some(LimitClause::LimitOffset { limit, offset, .. }) => {
                    (limit.is_some(), offset.is_some())
                }
                Some(LimitClause::OffsetCommaLimit { .. }) => (true, true),
                None => (false, false),
            };
            let joins: usize = select.from.iter().map(|table| table.joins.len()).sum();
            let ctes = query.with.as_ref().map_or(0, |with| with.cte_tables.len());
            let grouped = match &select.group_by {
                GroupByExpr::All(_) => true,
                GroupByExpr::Expressions(expressions, modifiers) => {
                    !expressions.is_empty() || !modifiers.is_empty()
                }
            };
            format!(
                "select:{}:{}:{offset}:{joins}:{ctes}:{grouped}:{}:{}",
                if select.selection.is_some() {
                    "where"
                } else {
                    "none"
                },
                limit || query.fetch.is_some() || select.top.is_some(),
                select.distinct.is_some(),
                !query.locks.is_empty()
            )
        }
        Statement::Update(stmt) => format!(
            "update:{}:{}:{}",
            unbounded(stmt.selection.as_ref()),
            stmt.limit.is_some(),
            stmt.from.is_none() && stmt.table.joins.is_empty()
        ),
        Statement::Delete(stmt) => {
            let tables = match &stmt.from {
                FromTable::WithFromKeyword(tables) | FromTable::WithoutKeyword(tables) => tables,
            };
            let single = tables.len() == 1
                && tables[0].joins.is_empty()
                && stmt.tables.len() <= 1
                && stmt.using.as_ref().is_none_or(Vec::is_empty);
            format!(
                "delete:{}:{}:{single}",
                unbounded(stmt.selection.as_ref()),
                stmt.limit.is_some()
            )
        }
        Statement::Insert(_) => "insert".into(),
        Statement::AlterTable(_) => "alter-table".into(),
        Statement::CreateIndex(_) => "create-index".into(),
        Statement::Drop {
            object_type: ObjectType::Index,
            ..
        } => "drop-index".into(),
        Statement::Drop {
            object_type: ObjectType::Table,
            ..
        } => "drop-table".into(),
        Statement::Truncate(_) => "truncate".into(),
        _ => "other".into(),
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let mut reader = io::stdin().lock();
    let mut header = String::new();
    (&mut reader).take(128 * 1024).read_line(&mut header)?;
    let Input { dialect, lengths } = serde_json::from_str(&header)?;
    let dialect: &dyn Dialect = match dialect.as_str() {
        "generic" => &GenericDialect {},
        "mysql" => &MySqlDialect {},
        "postgresql" => &PostgreSqlDialect {},
        "sqlserver" => &MsSqlDialect {},
        "sqlite" => &SQLiteDialect {},
        _ => return Err("Unknown SQL dialect".into()),
    };
    if lengths.len() > 2000
        || lengths.iter().any(|&size| size > 2 * 1024 * 1024)
        || lengths.iter().sum::<usize>() > 16 * 1024 * 1024
    {
        return Err("Invalid SQL sample sizes".into());
    }
    let mut results = Vec::<Json>::new();
    for length in lengths {
        let mut bytes = vec![0; length];
        reader.read_exact(&mut bytes)?;
        let sql = std::str::from_utf8(&bytes)?;
        let start = Instant::now();
        let parsed = Parser::new(dialect)
            .with_recursion_limit(64)
            .try_with_sql(sql)
            .and_then(|mut parser| parser.parse_statements());
        let nanos = start.elapsed().as_nanos();
        let facts = parsed
            .as_ref()
            .ok()
            .map(|statements| statements.iter().map(structure).collect::<Vec<_>>());
        let lines = parsed.as_ref().ok().map(|statements| {
            statements
                .iter()
                .map(|stmt| stmt.span().start.line)
                .collect::<Vec<_>>()
        });
        results.push(json!({"facts": facts, "lines": lines, "nanos": nanos}));
    }
    serde_json::to_writer(io::stdout().lock(), &results)?;
    Ok(())
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--protocol") {
        println!("1");
    } else if run().is_err() {
        eprintln!("SQL comparison could not complete.");
        std::process::exit(2);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn write_signals_distinguish_missing_predicates_and_bounds() {
        let statements = Parser::parse_sql(
            &MySqlDialect {},
            "UPDATE t SET n = 1 WHERE 1 = 1; DELETE FROM t LIMIT 5; DELETE FROM t WHERE id = ?",
        )
        .unwrap();
        assert_eq!(
            statements.iter().map(structure).collect::<Vec<_>>(),
            [
                "update:true:false:true",
                "delete:true:true:true",
                "delete:false:false:true"
            ]
        );
    }
}
