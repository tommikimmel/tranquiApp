package com.tranqui.app.controller;

import com.tranqui.app.model.Rol;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

/** Los mismos casos contra PostgreSQL 15, con la colación de producción. */
@Testcontainers(disabledWithoutDocker = true)
class AdminUsuariosPaginadosPostgresTest extends AdminUsuariosPaginadosTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:15-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.flyway.enabled", () -> "true");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "update");
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("usuarios.admin.colacion", () -> "COLLATE \"es-x-icu\"");
    }

    @Test
    void orden_porNombreIgnoraTildes() throws Exception {
        crear("alvaro@tranqui.com", Rol.PSIQUIATRA, "Álvaro", "Díaz", true, 7);
        assertThat(emails(pagina("orden=usuario&rol=PSIQUIATRA"))).startsWith("alvaro@tranqui.com", "bruno@tranqui.com");
    }
}
