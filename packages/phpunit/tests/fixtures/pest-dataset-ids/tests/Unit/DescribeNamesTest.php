<?php

describe('something', function () {
    it('takes data', function ($number) {
        expect($number)->toBeInt();
    })->with([1, 2]);
});

describe('Big Thing', function () {
    it('takes data', function ($number) {
        expect($number)->toBeInt();
    })->with([1, 2]);
});

describe('a-b', function () {
    it('takes data', function ($number) {
        expect($number)->toBeInt();
    })->with([1, 2]);
});

describe('購物車', function () {
    it('可以結帳', function ($number) {
        expect($number)->toBeInt();
    })->with([1, 2]);
});
