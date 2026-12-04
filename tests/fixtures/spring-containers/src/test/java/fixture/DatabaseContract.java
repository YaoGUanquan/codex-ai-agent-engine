package fixture;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

abstract class DatabaseContract {
    @SpringBootApplication
    static class Application {}

    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactions;

    @Test
    void readsCommittedRowsAndRollsBackUncommittedChanges() {
        jdbc.execute("create table acceptance_fixture (id integer primary key)");
        try {
            jdbc.update("insert into acceptance_fixture (id) values (1)");
            assertThat(jdbc.queryForObject("select id from acceptance_fixture", Integer.class)).isEqualTo(1);
            new TransactionTemplate(transactions).executeWithoutResult(status -> {
                jdbc.update("insert into acceptance_fixture (id) values (2)");
                assertThat(jdbc.queryForObject("select count(*) from acceptance_fixture", Integer.class)).isEqualTo(2);
                status.setRollbackOnly();
            });
            assertThat(jdbc.queryForList("select id from acceptance_fixture", Integer.class)).containsExactly(1);
        } finally {
            jdbc.execute("drop table acceptance_fixture");
        }
        assertThat(jdbc.queryForObject("select to_regclass('acceptance_fixture') is null", Boolean.class)).isTrue();
    }
}
