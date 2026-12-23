<?php

it('is it ready?', function () {
    expect(true)->toBeTrue();
});

it('adds 1+1, (really)?', function ($number) {
    expect($number)->toBeInt();
})->with([1, 2]);

describe('who is it?', function () {
    it('greets a user', function () {
        expect(true)->toBeTrue();
    });
});

it('is something else', function () {
    expect(true)->toBeTrue();
});

it('splits a|b', function () {
    expect(true)->toBeTrue();
});

it('raises a^b', function () {
    expect(true)->toBeTrue();
});

it('repeats a{2}', function () {
    expect(true)->toBeTrue();
});

it('divides a/b', function () {
    expect(true)->toBeTrue();
});

it('reads /** a comment */', function () {
    expect(true)->toBeTrue();
});

it('halves 1/2', function ($number) {
    expect($number)->toBeInt();
})->with([1, 2]);

describe('and/or', function () {
    it('picks one', function () {
        expect(true)->toBeTrue();
    });
});
