package fixture;

import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(classes = DatabaseContract.Application.class, properties = {
    "spring.docker.compose.file=compose.fixture.yaml",
    "spring.docker.compose.skip.in-tests=false",
    "spring.docker.compose.lifecycle-management=start-and-stop"
})
class ComposeDatabaseTest extends DatabaseContract {}
