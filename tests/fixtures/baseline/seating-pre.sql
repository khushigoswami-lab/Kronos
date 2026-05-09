--
-- PostgreSQL database dump
--

\restrict FwDw28ZhCAgbfSLOkVjxS9AQ6tefiA2mmretXr5aoogxNCJUBcOYfgXw42uEGdC

-- Dumped from database version 15.15
-- Dumped by pg_dump version 15.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: SeatingOrder; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."SeatingOrder" (id, "chapterId", status, "monthLabel", "publishedAt", "publishedBy", "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: SeatingAssignment; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."SeatingAssignment" (id, "orderId", "seatNumber", "assignmentType", "memberId", "roleDefinitionId", "isVisitorAnchor") FROM stdin;
\.


--
-- Data for Name: SeatingLayoutDefaults; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."SeatingLayoutDefaults" (id, "chapterId", "ltSeats", "innerPerSide", "middlePerSide", "outerPerSide", "showrunnerMemberId", "updatedAt", "createdAt") FROM stdin;
\.


--
-- PostgreSQL database dump complete
--

\unrestrict FwDw28ZhCAgbfSLOkVjxS9AQ6tefiA2mmretXr5aoogxNCJUBcOYfgXw42uEGdC

